//go:build unit

package handler

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	middleware "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type geminiResponsesHandlerUpstream struct {
	compatStreamUsageUpstream
	paths []string
}

func (u *geminiResponsesHandlerUpstream) Do(req *http.Request, _ string, _ int64, _ int) (*http.Response, error) {
	u.calls++
	u.paths = append(u.paths, req.URL.Path)
	return u.response, nil
}

// /v1/responses on a Gemini target must reach the Gemini compat forwarder
// (generateContent), not the Anthropic Messages forwarder, and bill once.
func TestGatewayResponses_GeminiAccountUsesGeminiCompat(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cfg := &config.Config{}
	groupID := int64(9400)
	group := &service.Group{ID: groupID, Hydrated: true, Platform: service.PlatformGemini, Status: service.StatusActive, RateMultiplier: 1}
	account := &service.Account{
		ID: 9401, Platform: service.PlatformGemini, Type: service.AccountTypeAPIKey,
		Status: service.StatusActive, Schedulable: true, Concurrency: 1,
		Credentials:   map[string]any{"api_key": "test-key"},
		AccountGroups: []service.AccountGroup{{AccountID: 9401, GroupID: groupID}},
	}
	snapshot := service.NewSchedulerSnapshotService(&fakeSchedulerCache{accounts: []*service.Account{account}}, nil, nil, nil, nil)
	usageRepo := &openAIWSUsageHandlerUsageLogRepoStub{created: make(chan *service.UsageLog, 2)}
	billingRepo := &compatStreamUsageBillingRepo{}
	billingCache := service.NewBillingCacheService(newHandlerInflightCache(100), nil, nil, nil, nil, nil, cfg, nil)
	t.Cleanup(billingCache.Stop)

	upstreamBody := `data: {"candidates":[{"content":{"role":"model","parts":[{"text":"hi from gemini"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":9,"candidatesTokenCount":3}}` + "\n\n"
	upstream := &geminiResponsesHandlerUpstream{compatStreamUsageUpstream: compatStreamUsageUpstream{response: &http.Response{
		StatusCode: http.StatusOK,
		Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
		Body:       io.NopCloser(strings.NewReader(upstreamBody)),
	}}}
	gw := service.NewGatewayService(
		nil, &fakeGroupRepo{group: group}, usageRepo, billingRepo, nil, nil, nil, nil, cfg,
		snapshot, nil, service.NewBillingService(cfg, nil), nil, nil, nil, upstream,
		&service.DeferredService{}, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil,
	)
	h := &GatewayHandler{
		gatewayService:      gw,
		geminiCompatService: service.NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg),
		billingCacheService: billingCache, cfg: cfg, maxAccountSwitches: 1, maxAccountSwitchesGemini: 1,
		concurrencyHelper: NewConcurrencyHelper(service.NewConcurrencyService(&fakeConcurrencyCache{}), SSEPingFormatClaude, 0),
	}

	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	body := `{"model":"gemini-2.5-pro","stream":true,"input":"hello"}`
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", bytes.NewBufferString(body))
	c.Request.Header.Set("Content-Type", "application/json")
	apiKey := &service.APIKey{ID: 9402, UserID: 9403, GroupID: &groupID, Group: group, User: &service.User{ID: 9403, Balance: 100}}
	c.Set(string(middleware.ContextKeyAPIKey), apiKey)
	c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 9403})

	h.Responses(c)

	require.Equal(t, 1, upstream.calls)
	require.Len(t, upstream.paths, 1)
	require.Contains(t, upstream.paths[0], ":streamGenerateContent")
	out := rec.Body.String()
	require.Contains(t, out, "hi from gemini")
	require.Equal(t, 1, strings.Count(out, "event: response.completed"), out)

	billingRepo.mu.Lock()
	defer billingRepo.mu.Unlock()
	require.Len(t, billingRepo.commands, 1, "usage must be settled exactly once")
	require.Equal(t, 9, billingRepo.commands[0].InputTokens)
	require.Equal(t, 3, billingRepo.commands[0].OutputTokens)
}
