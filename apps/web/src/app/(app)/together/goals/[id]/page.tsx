"use client";

import { PartnerNotice } from "@/features/couple/components/partner-notice";
import { zodResolver } from "@hookform/resolvers/zod";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { useCouple } from "@/features/couple/hooks";
import { useAddProgress, useGoal, useUpdateGoal } from "@/features/together/hooks";
import { sumOf } from "@/features/together/goals";
import { goalSchema, progressSchema } from "@/lib/api/schemas";
import type { Goal } from "@/lib/api/types";
import { dayNum, daysUntil, naira, range, shortMonth } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { today } from "@/lib/today";
import { Main } from "@/components/layout/screen";
import { PickRow } from "@/components/ui/pick-row";
import { QueryState, inPage } from "@/components/ui/query-state";
import {
  BareInput,
  Bar,
  BottomActions,
  Button,
  Field,
  Initial,
  Micro,
  Para,
  Section,
  cx,
  Sheet,
  Skeleton,
  Title,
  TopBar,
  Odometer,
} from "@/components/ui/kit";

// Strips non-digits from the free-typed input, then reuses progressSchema's amount validation.
const progressFormSchema = z.object({
  amount: z
    .string()
    .transform((v) => Number(v.replace(/[^\d]/g, "")))
    .pipe(progressSchema.shape.amount),
});
type ProgressFormInput = z.input<typeof progressFormSchema>;
type ProgressFormOutput = z.output<typeof progressFormSchema>;

// The unit stays as it was: changing it would give what's already added a new meaning.
const editSchema = goalSchema
  .pick({ title: true, why: true, target: true, start_date: true, end_date: true })
  .refine((v) => v.end_date >= v.start_date, {
    path: ["end_date"],
    message: "This is before it starts.",
  });
type EditInput = z.infer<typeof editSchema>;

/** Mounted only while open, so it starts from the goal as it is now. */
function EditGoalSheet({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const update = useUpdateGoal();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<EditInput>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      title: goal.title,
      why: goal.why ?? "",
      target: goal.target,
      start_date: goal.start_date,
      end_date: goal.end_date,
    },
  });
  const onSubmit = (v: EditInput) =>
    update.mutate(
      // An empty "why" is sent too, so it can be cleared.
      { id: goal.id, patch: { ...v, why: v.why ?? "" } },
      { onSuccess: onClose, onQueued: onClose },
    );
  return (
    <Sheet open onClose={onClose} dirty={isDirty} title="Edit goal" labelledBy="goal-edit-h">
      <form method="post" onSubmit={handleSubmit(onSubmit)} className="contents" noValidate>
        <Field label="Name" maxLength={80} error={errors.title?.message} {...register("title")} />
        <Field label="Why it matters" maxLength={200} {...register("why")} />
        <Controller
          name="target"
          control={control}
          render={({ field }) => (
            <Field
              label={goal.unit === "naira" ? "Target (₦)" : "Target"}
              inputMode="numeric"
              value={field.value ? String(field.value) : ""}
              onChange={(e) => field.onChange(Number(e.target.value.replace(/\D/g, "")) || 0)}
              error={errors.target?.message}
            />
          )}
        />
        <div className="flex flex-col">
          <Controller
            name="start_date"
            control={control}
            render={({ field }) => (
              <PickRow
                icon="calendar"
                label="Starts"
                value={field.value}
                type="date"
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            name="end_date"
            control={control}
            render={({ field }) => (
              <PickRow
                icon="calendar"
                label="Ends"
                value={field.value}
                type="date"
                onChange={field.onChange}
                last
              />
            )}
          />
          {errors.end_date ? (
            <div role="alert" className="text-support text-red">
              {errors.end_date.message}
            </div>
          ) : null}
        </div>
        <div className="flex flex-col gap-1">
          <Button type="submit" loading={update.isPending}>
            Save
          </Button>
          <Button type="button" variant="text" onClick={onClose}>
            Not now
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

export default function GoalDetail() {
  const { id } = useParams<{ id: string }>();
  const goal = useGoal(id);
  const couple = useCouple();
  const add = useAddProgress();
  const update = useUpdateGoal();
  const [open, setOpen] = useState(false);
  // Putting right an amount entered wrong: the same box, taking off instead.
  const [taking, setTaking] = useState(false);
  const [editing, setEditing] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<ProgressFormInput, unknown, ProgressFormOutput>({
    resolver: zodResolver(progressFormSchema),
    defaultValues: { amount: "" },
  });
  const close = () => {
    reset();
    setOpen(false);
    setTaking(false);
  };
  return (
    <>
      <TopBar
        back="Goals"
        backHref={routes.goals}
        right={
          goal.data ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="press flex h-11 items-center px-3 text-support font-semibold text-plum"
            >
              Edit
            </button>
          ) : undefined
        }
      />
      {editing && goal.data ? (
        <EditGoalSheet goal={goal.data} onClose={() => setEditing(false)} />
      ) : null}
      <QueryState
        queries={[goal]}
        frame={inPage}
        loading={
          <Main>
            <Skeleton />
          </Main>
        }
      >
        {(g) => {
          const total = sumOf(g);
          const pct = (total / g.target) * 100;
          const left = Math.max(0, g.target - total);
          const weeks = Math.max(0, Math.round(daysUntil(g.end_date, today()) / 7));
          const fmt = (n: number) =>
            g.unit === "naira"
              ? naira(n)
              : `${n.toLocaleString("en")} ${g.unit_label ?? ""}`.trim();
          const partner = couple.data?.partner?.display_name ?? "Partner";
          const onSubmit = (v: ProgressFormOutput) => {
            // Going past a goal is fine; ten times past it is a slip of the thumb.
            if (!taking && v.amount > g.target * 10) {
              setError("amount", {
                message: `That’s far more than ${fmt(g.target)}. Check the number.`,
              });
              return;
            }
            if (taking && v.amount > total) {
              setError("amount", { message: `There’s only ${fmt(total)} to take off.` });
              return;
            }
            add.mutate(
              { id: g.id, amount: taking ? -v.amount : v.amount },
              { onSuccess: close, onQueued: close },
            );
          };
          return (
            <>
              <Main>
                <div className="pt-3">
                  <Micro>{range(g.start_date, g.end_date)}</Micro>
                </div>
                <Title size="display" className="mt-2">
                  {g.title}
                </Title>
                {g.why ? <Para className="mt-1.5">{g.why}</Para> : null}
                <section className="mt-6 flex flex-col gap-3">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <Odometer
                      value={fmt(total)}
                      className={cx(
                        "max-w-full tracking-[-0.03em]",
                        fmt(total).length > 14 ? "text-title" : "text-display",
                      )}
                    />
                    <span className="text-[15px] text-stone">of {fmt(g.target)}</span>
                  </div>
                  <Bar pct={pct} label={`${fmt(total)} of ${fmt(g.target)}`} />
                  <div className="text-support text-stone">
                    {g.done
                      ? "Done together."
                      : `${fmt(left)} to go, with ${weeks} ${weeks === 1 ? "week" : "weeks"} left.`}
                  </div>
                </section>
                {g.progress.length ? (
                  <Section label="What we’ve added" className="mb-4 mt-6">
                    <ol className="m-0 list-none p-0">
                      {[...g.progress]
                        .sort((a, b) => b.date.localeCompare(a.date))
                        .map((p, i, arr) => (
                          <li
                            key={p.id}
                            className={`flex min-h-[52px] items-center gap-3 ${i === arr.length - 1 ? "" : "border-b border-line"}`}
                          >
                            <Initial
                              letter={
                                (p.user_id === couple.data?.me.id
                                  ? (couple.data?.me.display_name ?? "F")
                                  : partner)[0]
                              }
                              photoUrl={
                                p.user_id === couple.data?.me.id
                                  ? couple.data?.me.photo_url
                                  : couple.data?.partner?.photo_url
                              }
                            />
                            <span className="grow text-[16px]">{fmt(p.amount)}</span>
                            <span className="tabular text-support text-stone">
                              {dayNum(p.date)} {shortMonth(p.date)}
                            </span>
                          </li>
                        ))}
                    </ol>
                  </Section>
                ) : null}
              </Main>
              <BottomActions>
                {!g.done ? (
                  <>
                    <Button icon="plus" onClick={() => setOpen(true)}>
                      Add progress
                    </Button>
                    {/* Always offered, not just once the target is reached — a goal can end early. */}
                    <Button
                      variant="text"
                      loading={update.isPending}
                      onClick={() => update.mutate({ id: g.id, patch: { done: true } })}
                    >
                      Mark as done
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="text"
                    loading={update.isPending}
                    onClick={() => update.mutate({ id: g.id, patch: { done: false } })}
                  >
                    Still going
                  </Button>
                )}
              </BottomActions>
              <Sheet
                open={open}
                onClose={close}
                dirty={isDirty}
                title={taking ? "Take how much off?" : "What did you add?"}
                labelledBy="prog-h"
              >
                <form
                  method="post"
                  onSubmit={handleSubmit(onSubmit)}
                  className="contents"
                  noValidate
                >
                  <BareInput
                    label="Amount"
                    hideLabel
                    inputMode="numeric"
                    autoFocus
                    placeholder={g.unit === "naira" ? "₦40,000" : "1"}
                    data-field
                    className="tabular h-16 w-full rounded-input border border-edge bg-surface px-4 focus:border-plum focus:ring-4 focus:ring-plum/15 text-[28px] font-semibold text-ink"
                    error={errors.amount?.message}
                    {...register("amount")}
                  />
                  {/* Taking some off is a correction: nobody is told. */}
                  {taking ? null : <PartnerNotice />}
                  <div className="flex flex-col gap-1">
                    <Button type="submit" loading={add.isPending}>
                      {taking ? "Take it off" : "Add it"}
                    </Button>
                    {total > 0 && !taking ? (
                      <Button type="button" variant="text" onClick={() => setTaking(true)}>
                        Added too much? Take some off
                      </Button>
                    ) : null}
                    <Button type="button" variant="text" onClick={close}>
                      Not now
                    </Button>
                  </div>
                </form>
              </Sheet>
            </>
          );
        }}
      </QueryState>
    </>
  );
}
