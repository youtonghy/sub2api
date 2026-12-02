package apicompat

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestStopRawToSequences(t *testing.T) {
	cases := []struct {
		name string
		raw  string
		want []string
	}{
		{"empty", ``, nil},
		{"null", `null`, nil},
		{"string", `"END"`, []string{"END"}},
		{"array", `["a","","b"]`, []string{"a", "b"}},
		{"empty string", `""`, nil},
		{"malformed", `42`, nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, stopRawToSequences(json.RawMessage(tc.raw)))
		})
	}
}

func TestChatCompletionsToResponses_CarriesStop(t *testing.T) {
	req := &ChatCompletionsRequest{
		Model:    "gpt-4o",
		Messages: []ChatMessage{{Role: "user", Content: json.RawMessage(`"hi"`)}},
		Stop:     json.RawMessage(`"END"`),
	}
	out, err := ChatCompletionsToResponses(req)
	require.NoError(t, err)
	require.JSONEq(t, `["END"]`, string(out.Stop))
}

func TestChatToAnthropicViaResponses_StopSequences(t *testing.T) {
	req := &ChatCompletionsRequest{
		Model:    "claude-sonnet-4-6",
		Messages: []ChatMessage{{Role: "user", Content: json.RawMessage(`"hi"`)}},
		Stop:     json.RawMessage(`["\n","END"," "]`),
	}
	resReq, err := ChatCompletionsToResponses(req)
	require.NoError(t, err)
	anthReq, err := ResponsesToAnthropicRequest(resReq)
	require.NoError(t, err)
	// Whitespace-only sequences are rejected by Anthropic and must be dropped.
	require.Equal(t, []string{"END"}, anthReq.StopSeqs)
}

func TestResponsesToAnthropicRequest_NoStop(t *testing.T) {
	req := &ResponsesRequest{Model: "claude-sonnet-4-6", Input: json.RawMessage(`"hi"`)}
	out, err := ResponsesToAnthropicRequest(req)
	require.NoError(t, err)
	require.Nil(t, out.StopSeqs)
	body, err := json.Marshal(out)
	require.NoError(t, err)
	require.NotContains(t, string(body), "stop_sequences")
}

func TestAnthropicToResponses_CarriesStopSequences(t *testing.T) {
	req := &AnthropicRequest{
		Model:     "gpt-5.2",
		MaxTokens: 1024,
		StopSeqs:  []string{"END"},
		Messages:  []AnthropicMessage{{Role: "user", Content: json.RawMessage(`"hi"`)}},
	}
	out, err := AnthropicToResponses(req)
	require.NoError(t, err)
	require.JSONEq(t, `["END"]`, string(out.Stop))

	// And on to a Chat upstream through the Responses pivot.
	chatReq, err := ResponsesToChatCompletionsRequest(out)
	require.NoError(t, err)
	require.JSONEq(t, `["END"]`, string(chatReq.Stop))
}

func TestAnthropicToChatCompletionsRequest_StopSequencesCapped(t *testing.T) {
	req := &AnthropicRequest{
		Model:     "deepseek-chat",
		MaxTokens: 1024,
		StopSeqs:  []string{"a", "b", "c", "d", "e"},
		Messages:  []AnthropicMessage{{Role: "user", Content: json.RawMessage(`"hi"`)}},
	}
	out, err := AnthropicToChatCompletionsRequest(req)
	require.NoError(t, err)
	require.JSONEq(t, `["a","b","c","d"]`, string(out.Stop))

	req.StopSeqs = nil
	out, err = AnthropicToChatCompletionsRequest(req)
	require.NoError(t, err)
	require.Nil(t, out.Stop)
}
