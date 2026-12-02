package apicompat

import (
	"encoding/json"
	"strings"
)

// Stop sequences travel through the Responses pivot as ResponsesRequest.Stop.
// The Responses protocol itself has no such field, so callers that send a
// converted ResponsesRequest to a native Responses upstream must clear it.

// stopSequencesToRaw encodes Anthropic stop_sequences as a Chat/Responses
// "stop" array. Empty input yields nil so the field is omitted.
func stopSequencesToRaw(seqs []string) json.RawMessage {
	cleaned := cleanStopSequences(seqs)
	if len(cleaned) == 0 {
		return nil
	}
	raw, err := json.Marshal(cleaned)
	if err != nil {
		return nil
	}
	return raw
}

// stopRawToSequences decodes a Chat-style "stop" value (string or []string).
// Malformed values are dropped rather than failing the whole request, matching
// how the converters treat other optional sampling parameters.
func stopRawToSequences(raw json.RawMessage) []string {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return nil
	}
	var single string
	if err := json.Unmarshal(raw, &single); err == nil {
		return cleanStopSequences([]string{single})
	}
	var many []string
	if err := json.Unmarshal(raw, &many); err == nil {
		return cleanStopSequences(many)
	}
	return nil
}

// normalizeStopRaw canonicalises a Chat-style "stop" value into a JSON array,
// or nil when it carries no usable sequence.
func normalizeStopRaw(raw json.RawMessage) json.RawMessage {
	return stopSequencesToRaw(stopRawToSequences(raw))
}

func cleanStopSequences(seqs []string) []string {
	if len(seqs) == 0 {
		return nil
	}
	out := make([]string, 0, len(seqs))
	for _, seq := range seqs {
		if seq == "" {
			continue
		}
		out = append(out, seq)
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// maxChatStopSequences is the OpenAI Chat Completions limit; more entries 400.
const maxChatStopSequences = 4

// anthropicStopSequences drops whitespace-only entries, which the Anthropic
// Messages API rejects (Chat clients commonly send "\n").
func anthropicStopSequences(seqs []string) []string {
	out := make([]string, 0, len(seqs))
	for _, seq := range seqs {
		if strings.TrimSpace(seq) == "" {
			continue
		}
		out = append(out, seq)
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// chatStopRaw encodes stop sequences for a Chat Completions upstream, keeping
// at most maxChatStopSequences entries.
func chatStopRaw(seqs []string) json.RawMessage {
	cleaned := cleanStopSequences(seqs)
	if len(cleaned) > maxChatStopSequences {
		cleaned = cleaned[:maxChatStopSequences]
	}
	return stopSequencesToRaw(cleaned)
}
