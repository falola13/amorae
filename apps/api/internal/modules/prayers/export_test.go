package prayers

import "log/slog"

// SuggestionBriefText lets the tests in prayers_test read the brief as sent.
func SuggestionBriefText(b SuggestionBrief) string { return suggestionBrief(b) }

func nilLogger() *slog.Logger { return slog.New(slog.DiscardHandler) }
