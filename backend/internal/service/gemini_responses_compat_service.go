package service

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/apicompat"
	"github.com/gin-gonic/gin"
)

// ForwardAsResponses serves OpenAI Responses clients through Gemini accounts.
// The request goes Responses → Anthropic Messages → Gemini generateContent,
// and the reply comes back Gemini → Anthropic events → Responses, sharing the
// upstream, retry and error handling with ForwardAsChatCompletions.
func (s *GeminiMessagesCompatService) ForwardAsResponses(
	ctx context.Context,
	c *gin.Context,
	account *Account,
	body []byte,
) (*ForwardResult, error) {
	startTime := time.Now()

	normalizedBody, normalized, err := normalizeOpenAIResponsesLegacyIngressWithConfig(s.cfg, body)
	if err != nil {
		return nil, s.writeResponsesCompatError(c, http.StatusBadRequest, "invalid_request_error", err.Error())
	}
	if normalized {
		body = normalizedBody
	}

	// Lower Codex client-side tools (custom, namespace, tool_search) to function
	// tools, and restore them on the way back.
	adaptedBody, clientToolMapping, err := adaptResponsesClientToolsForAnthropic(body)
	if err != nil {
		return nil, s.writeResponsesCompatError(c, http.StatusBadRequest, "invalid_request_error", "Failed to parse request body")
	}

	var responsesReq apicompat.ResponsesRequest
	if err := json.Unmarshal(adaptedBody, &responsesReq); err != nil {
		return nil, s.writeResponsesCompatError(c, http.StatusBadRequest, "invalid_request_error", "Failed to parse request body")
	}
	if strings.TrimSpace(responsesReq.Model) == "" {
		return nil, s.writeResponsesCompatError(c, http.StatusBadRequest, "invalid_request_error", "model is required")
	}

	originalModel := responsesReq.Model
	clientStream := responsesReq.Stream
	// Gemini keeps no server-side conversation state for us.
	responsesReq.PreviousResponseID = ""

	var responseFormat json.RawMessage
	if responsesReq.Text != nil {
		responseFormat = apicompat.ResponsesTextFormatToChatResponseFormat(responsesReq.Text.Format)
	}

	anthropicReq, err := apicompat.ResponsesToAnthropicRequest(&responsesReq)
	if err != nil {
		return nil, s.writeResponsesCompatError(c, http.StatusBadRequest, "invalid_request_error", err.Error())
	}
	anthropicReq.Stream = clientStream

	claudeBody, err := json.Marshal(anthropicReq)
	if err != nil {
		return nil, fmt.Errorf("marshal responses compat request: %w", err)
	}

	return s.forwardClaudeBodyViaGeminiCompat(ctx, c, account, claudeBody, responseFormat, originalModel, clientStream, startTime, s.geminiResponsesClient(clientToolMapping))
}

func (s *GeminiMessagesCompatService) geminiResponsesClient(clientToolMapping apicompat.ResponsesClientToolMapping) geminiCompatClient {
	return geminiCompatClient{
		writeError: s.writeResponsesCompatError,
		writeResponse: func(c *gin.Context, anthropicResp *apicompat.AnthropicResponse, originalModel string) error {
			responsesResp := apicompat.AnthropicToResponsesResponse(anthropicResp)
			responsesResp.Model = originalModel
			payload, err := json.Marshal(responsesResp)
			if err != nil {
				return s.writeResponsesCompatError(c, http.StatusBadGateway, "upstream_error", "Failed to encode response")
			}
			payload, _, err = apicompat.RestoreResponsesClientToolPayload(payload, clientToolMapping)
			if err != nil {
				return s.writeResponsesCompatError(c, http.StatusBadGateway, "upstream_error", "Failed to restore client tools")
			}
			// Gemini streaming headers may already be copied; force JSON.
			c.Writer.Header().Set("Content-Type", "application/json; charset=utf-8")
			c.Data(http.StatusOK, "application/json; charset=utf-8", payload)
			return nil
		},
		newStreamSink: func(c *gin.Context, originalModel string) geminiCompatStreamSink {
			return newGeminiResponsesStreamSink(c.Writer, originalModel, clientToolMapping)
		},
	}
}

func (s *GeminiMessagesCompatService) writeResponsesCompatError(c *gin.Context, status int, errType, message string) error {
	writeResponsesError(c, status, errType, message)
	return fmt.Errorf("%s", message)
}

// geminiResponsesStreamSink converts Anthropic stream events into Responses SSE.
type geminiResponsesStreamSink struct {
	w        io.Writer
	state    *apicompat.AnthropicEventToResponsesState
	restorer *apicompat.ResponsesClientToolStreamRestorer
}

func newGeminiResponsesStreamSink(w io.Writer, originalModel string, clientToolMapping apicompat.ResponsesClientToolMapping) *geminiResponsesStreamSink {
	state := apicompat.NewAnthropicEventToResponsesState()
	state.Model = originalModel
	return &geminiResponsesStreamSink{
		w:        w,
		state:    state,
		restorer: apicompat.NewResponsesClientToolStreamRestorer(clientToolMapping),
	}
}

func (k *geminiResponsesStreamSink) writeEvents(events []apicompat.ResponsesStreamEvent) bool {
	for _, event := range events {
		for _, restored := range k.restorer.Restore(event) {
			sse, err := apicompat.ResponsesEventToSSE(restored)
			if err != nil {
				continue
			}
			if _, err := io.WriteString(k.w, sse); err != nil {
				return true
			}
		}
	}
	return false
}

func (k *geminiResponsesStreamSink) emit(evt *apicompat.AnthropicStreamEvent) bool {
	return k.writeEvents(apicompat.AnthropicEventToResponsesEvents(evt, k.state))
}

func (k *geminiResponsesStreamSink) setFinalUsage(usage ClaudeUsage) {
	k.state.InputTokens = usage.InputTokens
	k.state.CacheReadInputTokens = usage.CacheReadInputTokens
}

func (k *geminiResponsesStreamSink) finish() bool {
	return k.writeEvents(apicompat.FinalizeAnthropicResponsesStream(k.state))
}
