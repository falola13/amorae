"use client";

import { useAskBeforeBack } from "@/lib/hooks/use-overlay";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { BareTextarea, Button, ComposeBar, Para, Segmented, Sheet } from "@/components/ui/kit";
import { PickRow } from "@/components/ui/pick-row";
import { useCreateGoal } from "@/features/together/hooks";
import { goalSchema, type GoalInput } from "@/lib/api/schemas";
import { addDays, iso, naira } from "@/lib/dates";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";
import { today } from "@/lib/today";

export default function NewGoalPage() {
  const create = useCreateGoal();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<GoalInput>({
    resolver: zodResolver(goalSchema),
    defaultValues: {
      title: "",
      why: "",
      target: 0,
      unit: "naira",
      start_date: iso(today()),
      end_date: iso(addDays(today(), 90)),
    },
  });
  const unit = useWatch({ control, name: "unit" });
  const [leaving, setLeaving] = useState(false);
  // Started from Our story as well as from Goals.
  const { goBack: leave } = useGoBack(routes.goals);
  const cancel = () => (isDirty ? setLeaving(true) : leave());
  useAskBeforeBack(isDirty, () => setLeaving(true));
  const onSubmit = (v: GoalInput) =>
    create.mutate(
      { ...v, why: v.why || undefined },
      {
        onSuccess: leave,
        onQueued: leave,
      },
    );
  return (
    <>
      <ComposeBar
        onCancel={cancel}
        label="New goal"
        onDone={() => void handleSubmit(onSubmit)()}
        busy={create.isPending}
      />
      <main className="flex grow flex-col">
        <form
          method="post"
          onSubmit={handleSubmit(onSubmit)}
          className="flex grow flex-col px-6 pt-5"
          noValidate
        >
          <BareTextarea
            label="What would you like to build together?"
            rows={2}
            placeholder="Such as: save &#8358;500,000 together"
            autoFocus
            className="min-h-[72px] text-title leading-[1.25]"
            aria-invalid={!!errors.title}
            {...register("title")}
          />
          {errors.title ? (
            <div role="alert" className="mt-1 text-support text-red">
              {errors.title.message}
            </div>
          ) : null}
          <div className="mt-4">
            <BareTextarea
              label="Why it matters"
              rows={2}
              placeholder="Such as: so December feels generous"
              className="min-h-[56px] text-bodylg"
              {...register("why")}
            />
          </div>
          <div className="pebble mt-6 flex flex-col px-[22px] py-1 [&>*:last-child]:border-b-0">
            <Controller
              name="target"
              control={control}
              render={({ field }) => (
                <PickRow
                  icon="target"
                  label="Target"
                  value={field.value ? String(field.value) : ""}
                  type="text"
                  onChange={(v) => field.onChange(Number(v.replace(/[^\d]/g, "")) || 0)}
                  placeholder={unit === "naira" ? "₦500,000" : "A number"}
                  display={field.value && unit === "naira" ? naira(field.value) : undefined}
                />
              )}
            />
            {errors.target ? (
              <div role="alert" className="py-1 text-support text-red">
                {errors.target.message}
              </div>
            ) : null}
            <Controller
              name="unit"
              control={control}
              render={({ field }) => (
                <div className="flex h-[54px] items-center gap-3.5 border-b border-line text-[16px] font-medium">
                  <span className="w-[22px]" />
                  <span className="grow">Unit</span>
                  <Segmented
                    label="Unit"
                    options={[
                      { value: "naira", label: "Naira" },
                      { value: "count", label: "Steps" },
                    ]}
                    value={field.value}
                    onChange={field.onChange}
                  />
                </div>
              )}
            />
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
          </div>
          <button type="submit" className="sr-only">
            Save
          </button>
        </form>
      </main>

      <Sheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Leave without saving?"
        labelledBy="goal-leave-h"
      >
        <Para>What you have written here won&rsquo;t be kept.</Para>
        <div className="flex flex-col gap-1">
          <Button onClick={() => setLeaving(false)}>Keep writing</Button>
          <Button variant="text" onClick={leave}>
            Leave
          </Button>
        </div>
      </Sheet>
    </>
  );
}
