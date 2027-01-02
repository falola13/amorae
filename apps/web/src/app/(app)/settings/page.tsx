"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { Main } from "@/components/layout/screen";
import {
  Button,
  Para,
  Section,
  Segmented,
  Sheet,
  SettingRow,
  Skeleton,
  Switch,
  Title,
  TopBar,
} from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { assistWrites } from "@/features/assist/api";
import { useAssist, useSharedAssist } from "@/features/assist/hooks";
import { SharedSheet } from "@/features/assist/shared";
import { logOut } from "@/features/auth/logout";
import { DeleteAccountSheet } from "@/features/couple/components/delete-account-sheet";
import { useCouple, useEndedCouples, useMe } from "@/features/couple/hooks";
import { setSeasonsOn, setSnowOn, useSeasonsOn, useSnowOn } from "@/features/season/hooks";
import { usePrefs } from "@/features/settings/hooks";
import { cityLabel } from "@/features/settings/zone";
import { readableMessage } from "@/lib/query/client";
import { useWrite } from "@/lib/query/mutations";
import { usePausedCount } from "@/lib/query/offline";
import { clearSignedInState } from "@/lib/query/persist";
import { notify } from "@/lib/store/toast";
import { longDate, time12 } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { useTheme } from "@/lib/theme";
import { useInstall } from "@/lib/pwa/install";
import { usePush } from "@/lib/pwa/push";

export default function SettingsPage() {
  // Reads the account rather than the couple, so it works before pairing and after leaving one.
  const me = useMe().data;
  const couple = useCouple();
  const ended = useEndedCouples();
  const prefs = usePrefs();
  const install = useInstall();
  const push = usePush();
  const seasons = useSeasonsOn();
  const snow = useSnowOn();
  const theme = useTheme();
  const assist = useAssist().data;
  const stopAssist = useWrite(assistWrites.withdraw);
  const [agreeing, setAgreeing] = useState(false);
  const stopShared = useWrite(assistWrites.withdrawShared);
  const tap = useRef<{ x: number; y: number } | null>(null);
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<"logout" | "delete" | null>(null);
  const paired = Boolean(couple.data);
  const partner = couple.data?.partner?.display_name;
  const sharedAi = useSharedAssist(paired).data;
  // Surfaced near the top since it's time-limited (auto-deletes).
  const pastSpace = ended.data?.[0];
  // Unsynced local changes are dropped on logout, so the confirmation warns about it.
  const unsynced = usePausedCount();
  const logout = () => logOut(qc);
  // The account is already gone, so clear this device even if the logout can't be sent.
  const deleted = async () => {
    clearSignedInState(qc);
    await logOut(qc);
  };
  return (
    <>
      {/* Not one of the phone's tabs, and no menu at all without a couple. */}
      {paired ? (
        <div className="md:hidden">
          <TopBar back="Home" backHref={routes.home} />
        </div>
      ) : (
        <TopBar back="Your space" backHref={routes.couple()} />
      )}
      <Main>
        <div className="pt-1.5">
          <Title>Settings</Title>
        </div>
        {pastSpace ? (
          <Section label="Your past space" className="mt-[26px]">
            <SettingRow
              icon="clock"
              label={pastSpace.name}
              value={`Until ${longDate(pastSpace.read_only_until.slice(0, 10))}`}
              href={routes.settingsPastSpace}
              last
            />
          </Section>
        ) : null}
        {me ? (
          <Section label={partner ? `You and ${partner}` : "You"} className="mt-[26px]">
            <SettingRow
              icon="user"
              label="Profile"
              value={me.display_name}
              href={routes.settingsProfile}
            />
            <SettingRow
              icon="users"
              label="Couple"
              value={
                !paired
                  ? "Not started yet"
                  : partner
                    ? `With ${partner}`
                    : "Waiting for your partner"
              }
              href={paired ? routes.settingsCouple : routes.couple()}
              last
            />
          </Section>
        ) : (
          <div className="mt-[26px]">
            <Skeleton lines={2} />
          </div>
        )}
        <Section label="Reminders" className="mt-[26px]">
          <QueryState queries={[prefs]} loading={<Skeleton lines={2} />}>
            {(p) => (
              <>
                <SettingRow
                  icon="bell"
                  label="Notifications"
                  value={
                    // What the phone allows comes first: a saved "on" reaches nobody without it.
                    push.state === "denied"
                      ? "Blocked"
                      : push.state !== "granted"
                        ? "Off on this phone"
                        : Object.values(p).some((v) => v === true)
                          ? "On"
                          : "Off"
                  }
                  href={routes.settingsNotifications}
                />
                <SettingRow
                  icon="clock"
                  label="Prayer reminder"
                  value={p.prayer_reminder ? time12(p.reminder_time) : "Off"}
                  href={routes.settingsNotifications}
                />
              </>
            )}
          </QueryState>
          {me ? (
            <SettingRow
              icon="globe"
              label="Time zone"
              value={cityLabel(me.timezone)}
              href={routes.settingsProfile}
              last
            />
          ) : null}
        </Section>
        <Section label="Appearance" className="mt-[26px]">
          {/* The wipe starts where the finger landed; Segmented's onChange carries only the value. */}
          <div
            className="border-b border-line py-3"
            onPointerDownCapture={(e) => {
              tap.current = { x: e.clientX, y: e.clientY };
            }}
          >
            <Segmented
              label="Appearance"
              value={theme.choice}
              onChange={(v) => theme.setChoice(v, tap.current ?? undefined)}
              options={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Night" },
                {
                  value: "system",
                  // "Match phone" doesn't fit a third of a narrow screen; it is still what's read aloud.
                  label: (
                    <>
                      <span aria-hidden="true">Auto</span>
                      <span className="sr-only">Match phone</span>
                    </>
                  ),
                },
              ]}
            />
          </div>
          {/* On this device only: one of you can keep it plain. */}
          <div
            className={`flex h-[54px] items-center gap-3.5 text-[16px] font-medium${seasons ? " border-b border-line" : ""}`}
          >
            <Icon name="gift" size={22} className="text-stone" />
            <span className="grow">Seasonal touches</span>
            <Switch checked={seasons} onChange={setSeasonsOn} label="Seasonal touches" />
          </div>
          {seasons ? (
            <div className="flex h-[54px] items-center gap-3.5 pl-9 text-[16px] font-medium">
              <span className="grow">Falling snow</span>
              <Switch checked={snow} onChange={setSnowOn} label="Falling snow" />
            </div>
          ) : null}
        </Section>
        <Section label="App" className="mt-[26px]">
          <SettingRow
            icon="phone"
            label="Install Amorae"
            value={install.standalone ? "Installed" : "Not yet"}
            href={`${routes.install}?from=settings`}
          />
          {/* Was a "Coming soon" row that went nowhere; the policy is what exists. */}
          {/* Turning it on is asked where it is used, beside what it sends. */}
          {assist?.agreed ? (
            <div className="flex h-[54px] items-center gap-3.5 border-b border-line text-[16px] font-medium">
              <Icon name="pencil" size={22} className="text-stone" />
              <span className="grow">AI help with surprises</span>
              <Switch
                checked
                onChange={() =>
                  stopAssist.mutate(undefined, {
                    onSuccess: () => notify("Turned off. We’ll ask again if you go to use it."),
                    onError: (e) => notify(readableMessage(e)),
                  })
                }
                label="AI help with surprises"
              />
            </div>
          ) : null}
          {sharedAi?.on ? (
            <div className="flex min-h-[54px] items-center gap-3.5 border-b border-line py-2 text-[16px] font-medium">
              <Icon name="users" size={22} className="text-stone" />
              <span className="flex grow flex-col">
                AI for the two of you
                {sharedAi.mine !== sharedAi.partner ? (
                  <span className="text-support font-normal text-stone">
                    {sharedAi.mine
                      ? `Waiting for ${partner ?? "your partner"}`
                      : `${partner ?? "Your partner"} has said yes`}
                  </span>
                ) : null}
              </span>
              <Switch
                checked={sharedAi.mine}
                onChange={(on) =>
                  on
                    ? setAgreeing(true)
                    : stopShared.mutate(undefined, {
                        onSuccess: () => notify("Turned off for both of you."),
                        onError: (e) => notify(readableMessage(e)),
                      })
                }
                label="AI for the two of you"
              />
            </div>
          ) : null}
          <SettingRow icon="lock" label="Privacy" href={routes.privacy} last />
        </Section>
        <Section label="Account" className="mt-[26px]">
          <SettingRow icon="lock" label="Where you’re logged in" href={routes.settingsDevices} />
          <SettingRow
            icon="share"
            label="Download my data"
            href="/api/v1/users/me/export"
            download
            chevron={false}
          />
          <SettingRow
            icon="logout"
            label="Log out"
            chevron={false}
            onClick={() => setConfirm("logout")}
          />
          <SettingRow
            icon="trash"
            label="Delete account"
            tone="red"
            chevron={false}
            onClick={() => setConfirm("delete")}
            last
          />
        </Section>
        <div className="pb-2 pt-[22px] text-support text-stone">
          Amorae 1.0 &middot; Two hearts, one faith.
        </div>
      </Main>
      {agreeing ? <SharedSheet onClose={() => setAgreeing(false)} /> : null}
      <Sheet
        open={confirm === "logout"}
        onClose={() => setConfirm(null)}
        title="Log out of Amorae?"
        labelledBy="lo-h"
      >
        {unsynced > 0 ? (
          <Para className="text-red">
            {unsynced === 1 ? "1 change hasn’t" : `${unsynced} changes haven’t`} synced yet. If you
            log out now, {unsynced === 1 ? "it" : "they"}&rsquo;ll be lost. Reconnect first to keep{" "}
            {unsynced === 1 ? "it" : "them"}.
          </Para>
        ) : (
          <Para>
            Your prayers and everything you&rsquo;ve shared stay safe. You&rsquo;ll just need to log
            in again.
          </Para>
        )}
        <div className="flex flex-col gap-1 pt-1">
          <Button onClick={logout}>Log out</Button>
          <Button variant="text" onClick={() => setConfirm(null)}>
            Stay logged in
          </Button>
        </div>
      </Sheet>
      <DeleteAccountSheet
        open={confirm === "delete"}
        onClose={() => setConfirm(null)}
        partner={partner}
        onDeleted={deleted}
      />
    </>
  );
}
