package service

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func geminiResponsesTestService(responses ...*http.Response) (*GeminiMessagesCompatService, *queuedHTTPUpstreamStub) {
	upstream := &queuedHTTPUpstreamStub{responses: responses}
	return &GeminiMessagesCompatService{httpUpstream: upstream, cfg: &config.Config{}}, upstream
}

func geminiJSONResponse(status int, body string) *http.Response {
	return &http.Response{
		StatusCode: status,
		Header:     http.Header{"Content-Type": []string{"application/json"}},
		Body:       io.NopCloser(strings.NewReader(body)),
	}
}

func TestGeminiForwardAsResponses_NonStreamText(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc, upstream := geminiResponsesTestService(geminiJSONResponse(http.StatusOK,
		`{"candidates":[{"content":{"parts":[{"text":"hello there"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":11,"candidatesTokenCount":4}}`))
	body := []byte(`{"model":"gemini-2.5-pro","instructions":"be brief","stop":["END"],"input":[{"role":"user","content":[{"type":"input_text","text":"hi"}]}]}`)
	c, recorder := newAntigravityCompatContext(http.MethodPost, "/v1/responses", body)

	result, err := svc.ForwardAsResponses(context.Background(), c, geminiCompatThinkingTestAccount(), body)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, recorder.Code)
	require.Contains(t, recorder.Header().Get("Content-Type"), "application/json")

	require.Len(t, upstream.requestBodies, 1)
	sent := upstream.requestBodies[0]
	require.Equal(t, "be brief", gjson.GetBytes(sent, "systemInstruction.parts.0.text").String(), string(sent))
	require.Equal(t, "hi", gjson.GetBytes(sent, "contents.0.parts.0.text").String(), string(sent))
	require.Equal(t, `["END"]`, gjson.GetBytes(sent, "generationConfig.stopSequences").Raw, string(sent))

	out := recorder.Body.String()
	require.Equal(t, "response", gjson.Get(out, "object").String(), out)
	require.Equal(t, "gemini-2.5-pro", gjson.Get(out, "model").String(), out)
	require.Equal(t, "completed", gjson.Get(out, "status").String(), out)
	require.Equal(t, "hello there", gjson.Get(out, `output.#(type=="message").content.0.text`).String(), out)

	require.NotNil(t, result)
	require.False(t, result.Stream)
	require.Equal(t, "gemini-2.5-pro", result.Model)
	require.Equal(t, 11, result.Usage.InputTokens)
	require.Equal(t, 4, result.Usage.OutputTokens)
}

func TestGeminiForwardAsResponses_StreamToolCall(t *testing.T) {
	gin.SetMode(gin.TestMode)
	upstreamBody := `data: {"candidates":[{"content":{"role":"model","parts":[{"text":"Checking."}]}}]}` + "\n\n" +
		`data: {"candidates":[{"content":{"role":"model","parts":[{"functionCall":{"name":"lookup","args":{"q":"weather"}}}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":20,"candidatesTokenCount":7}}` + "\n\n"
	svc, upstream := geminiResponsesTestService(&http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader(upstreamBody)),
	})
	body := []byte(`{"model":"gemini-2.5-pro","stream":true,"tools":[{"type":"function","name":"lookup","parameters":{"type":"object","properties":{"q":{"type":"string"}}}}],"input":"what's the weather"}`)
	c, recorder := newAntigravityCompatContext(http.MethodPost, "/v1/responses", body)

	result, err := svc.ForwardAsResponses(context.Background(), c, geminiCompatThinkingTestAccount(), body)
	require.NoError(t, err)
	require.Len(t, upstream.requestBodies, 1)
	sent := upstream.requestBodies[0]
	require.Equal(t, "lookup", gjson.GetBytes(sent, "tools.0.functionDeclarations.0.name").String(), string(sent))

	out := recorder.Body.String()
	require.Contains(t, out, "event: response.created")
	require.Contains(t, out, "event: response.output_text.delta")
	require.Contains(t, out, "event: response.function_call_arguments.delta")
	require.Contains(t, out, "event: response.completed")
	require.NotContains(t, out, "[DONE]")
	require.Contains(t, out, `"name":"lookup"`)

	require.NotNil(t, result)
	require.True(t, result.Stream)
	require.Equal(t, 20, result.Usage.InputTokens)
	require.Equal(t, 7, result.Usage.OutputTokens)
	require.NotNil(t, result.FirstTokenMs)
}

func TestGeminiForwardAsResponses_TextFormatJSONSchema(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc, upstream := geminiResponsesTestService(geminiJSONResponse(http.StatusOK,
		`{"candidates":[{"content":{"parts":[{"text":"{\"score\":7,\"note\":null}"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":3,"candidatesTokenCount":5}}`))
	body := []byte(`{"model":"gemini-2.5-pro","text":{"format":{"type":"json_schema","name":"grade","strict":true,"schema":` + geminiResponseFormatTestSchema + `}},"input":"grade this"}`)
	c, recorder := newAntigravityCompatContext(http.MethodPost, "/v1/responses", body)

	_, err := svc.ForwardAsResponses(context.Background(), c, geminiCompatThinkingTestAccount(), body)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, recorder.Code)
	sent := upstream.requestBodies[0]
	require.Equal(t, "application/json", gjson.GetBytes(sent, "generationConfig.responseMimeType").String(), string(sent))
	require.JSONEq(t, geminiResponseFormatTestSchema, gjson.GetBytes(sent, "generationConfig.responseJsonSchema").Raw)
}

func TestGeminiForwardAsResponses_UpstreamBadRequestUsesResponsesErrorShape(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc, _ := geminiResponsesTestService(geminiJSONResponse(http.StatusBadRequest,
		`{"error":{"code":400,"message":"Invalid value at 'contents'","status":"INVALID_ARGUMENT"}}`))
	body := []byte(`{"model":"gemini-2.5-pro","input":"hi"}`)
	c, recorder := newAntigravityCompatContext(http.MethodPost, "/v1/responses", body)

	_, err := svc.ForwardAsResponses(context.Background(), c, geminiCompatThinkingTestAccount(), body)
	require.Error(t, err)
	require.Equal(t, http.StatusBadRequest, recorder.Code)
	out := recorder.Body.String()
	require.Equal(t, "invalid_request_error", gjson.Get(out, "error.code").String(), out)
	require.Contains(t, gjson.Get(out, "error.message").String(), "Invalid value", out)
}

func TestGeminiForwardAsResponses_FailoverOnUnauthorized(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc, _ := geminiResponsesTestService(geminiJSONResponse(http.StatusUnauthorized,
		`{"error":{"code":401,"message":"API key not valid","status":"UNAUTHENTICATED"}}`))
	body := []byte(`{"model":"gemini-2.5-pro","input":"hi"}`)
	c, recorder := newAntigravityCompatContext(http.MethodPost, "/v1/responses", body)

	_, err := svc.ForwardAsResponses(context.Background(), c, geminiCompatThinkingTestAccount(), body)
	var failoverErr *UpstreamFailoverError
	require.True(t, errors.As(err, &failoverErr), "err=%v", err)
	require.Equal(t, http.StatusUnauthorized, failoverErr.StatusCode)
	require.Zero(t, recorder.Body.Len(), "nothing may be written before failover")
}

func TestGeminiForwardAsResponses_RejectsMissingModel(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc, upstream := geminiResponsesTestService()
	body := []byte(`{"input":"hi"}`)
	c, recorder := newAntigravityCompatContext(http.MethodPost, "/v1/responses", body)

	_, err := svc.ForwardAsResponses(context.Background(), c, geminiCompatThinkingTestAccount(), body)
	require.Error(t, err)
	require.Equal(t, http.StatusBadRequest, recorder.Code)
	require.Equal(t, "model is required", gjson.Get(recorder.Body.String(), "error.message").String())
	require.Empty(t, upstream.requestBodies)
}
