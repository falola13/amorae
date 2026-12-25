package birthday

import (
	"strings"
	"testing"
	"time"
)

func date(y int, m time.Month, d int) time.Time { return time.Date(y, m, d, 0, 0, 0, 0, time.UTC) }

func born(month, day int, year *int) Person {
	return Person{DisplayName: "Ben Example", Month: &month, Day: &day, Year: year}
}

func TestNext(t *testing.T) {
	year := 1996

	o, ok := Next(born(3, 10, &year), date(2027, 3, 1))
	if !ok || !o.On.Equal(date(2027, 3, 10)) || o.DaysUntil != 9 || *o.Turning != 31 {
		t.Errorf("coming = %+v", o)
	}
	if !o.Previous.Equal(date(2026, 3, 10)) || !o.WritableFrom().Equal(date(2027, 2, 24)) {
		t.Errorf("previous %v, writable from %v", o.Previous, o.WritableFrom())
	}
	if o, _ := Next(born(3, 10, nil), date(2027, 3, 10)); o.DaysUntil != 0 || o.Turning != nil {
		t.Errorf("on the day = %+v", o)
	}
	if o, _ := Next(born(3, 10, nil), date(2027, 3, 11)); !o.On.Equal(date(2028, 3, 10)) {
		t.Errorf("the day after = %+v", o)
	}

	leap := born(2, 29, nil)
	if o, _ := Next(leap, date(2027, 1, 1)); !o.On.Equal(date(2027, 2, 28)) || !o.Previous.Equal(date(2026, 2, 28)) {
		t.Errorf("short year = %+v", o)
	}
	if o, _ := Next(leap, date(2027, 3, 1)); !o.On.Equal(date(2028, 2, 29)) || !o.Previous.Equal(date(2027, 2, 28)) {
		t.Errorf("into a leap year = %+v", o)
	}

	if _, ok := Next(Person{}, date(2027, 1, 1)); ok {
		t.Error("a birthday out of nothing")
	}
	if got := born(1, 1, nil).FirstName(); got != "Ben" {
		t.Errorf("first name = %q", got)
	}
}

func TestValidateLetter(t *testing.T) {
	if got, err := ValidateLetter("  Hello  "); err != nil || got != "Hello" {
		t.Errorf("got %q, %v", got, err)
	}
	for _, text := range []string{"   ", strings.Repeat("a", maxLetterRunes+1)} {
		if _, err := ValidateLetter(text); err == nil {
			t.Errorf("accepted %d characters", len(text))
		}
	}
}
