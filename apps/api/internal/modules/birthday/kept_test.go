package birthday_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
	"github.com/falola13/amorae/apps/api/internal/modules/birthday"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/metrics"
)

// Ben turns 31 on 10 March 2027. Ada writes; Ben makes a wish.
func TestService_ABirthdayIsKeptWhole(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	clock := time.Date(2027, 3, 5, 12, 0, 0, 0, time.UTC)
	svc := birthday.NewService(birthday.NewPostgresRepository(db), anniversary.NewPostgresRepository(db),
		fixedCouple{coupleID}, &album{}, func() time.Time { return clock })
	kept := func(who string) birthday.KeptBirthdays {
		t.Helper()
		id := ada
		if who == "ben" {
			id = ben
		}
		k, err := svc.Kept(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return k
	}
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}

	_, err := svc.Write(ctx, ada, "Happy birthday, love")
	must(err)
	morning, evening := "2027-03-08", "19:00"
	for _, d := range []birthday.Draft{
		{Kind: birthday.KindReason, Text: "Your laugh"},
		{Kind: birthday.KindMoment, Text: "Look outside", At: &evening},
		{Kind: birthday.KindNote, Text: "Two days", On: &morning},
	} {
		_, err := svc.AddSurprise(ctx, ada, d)
		must(err)
	}
	p, _, err := svc.AddPhoto(ctx, ada)
	must(err)
	_, err = svc.AttachPhoto(ctx, ada, p.ID)
	must(err)

	// Until the day is over there is nothing to look back on, and the birthday
	// person is given no hint that there will be.
	for _, at := range []time.Time{clock, time.Date(2027, 3, 10, 21, 0, 0, 0, time.UTC)} {
		clock = at
		if k := kept("ben"); len(k.Mine) != 0 || len(k.Partner) != 0 {
			t.Errorf("Ben at %s = %+v", at, k)
		}
	}
	_, err = svc.MakeWish(ctx, ben, "")
	must(err)

	// Nothing is sealed until it is written down, which the night still allows.
	clock = time.Date(2027, 3, 11, 0, 30, 0, 0, time.UTC)
	if k := kept("ben"); len(k.Mine) != 1 || k.Mine[0].Wished {
		t.Errorf("Ben just past midnight = %+v", k)
	}
	_, err = svc.MakeWish(ctx, ben, "A house by the sea")
	must(err)

	clock = time.Date(2027, 3, 11, 9, 0, 0, 0, time.UTC)
	k := kept("ben")
	if len(k.Mine) != 1 || len(k.Partner) != 0 {
		t.Fatalf("Ben the day after = %+v", k)
	}
	got := k.Mine[0]
	if got.Turning == nil || *got.Turning != 31 || got.Letter == nil || len(got.Photos) != 1 || !got.Wished {
		t.Errorf("kept = %+v", got)
	}
	if len(got.Opened) != 3 || got.Opened[0].Kind != birthday.KindNote || got.Opened[2].Kind != birthday.KindReason {
		t.Errorf("opened = %+v", got.Opened)
	}
	// Ada has what she gave, and no word that a wish was made.
	if a := kept("ada"); len(a.Mine) != 0 || len(a.Partner) != 1 || a.Partner[0].Wished || len(a.Partner[0].Opened) != 3 {
		t.Errorf("Ada the day after = %+v", a)
	}

	mux, rec := http.NewServeMux(), httptest.NewRecorder()
	birthday.NewHandler(svc).RegisterRoutes(httpx.NewRouter(mux, authAs(ben), metrics.New()))
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/birthday/kept", nil))
	body := rec.Body.String()
	if rec.Code != http.StatusOK || !strings.Contains(body, "Look outside") || !strings.Contains(body, "pictures.example") {
		t.Errorf("%d %s", rec.Code, body)
	}
	// The wish waits for the next birthday, even from the one who made it.
	if strings.Contains(body, "house") {
		t.Errorf("the wish was sent early: %s", body)
	}
}
