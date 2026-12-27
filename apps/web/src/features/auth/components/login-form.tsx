"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { Alert, Button, Field, LinkButton } from "@/components/ui/kit";
import { Bottom, ShowButton } from "@/components/ui/onboarding-bits";
import { NETWORK_ERROR_MESSAGE } from "@/lib/api/envelope";
import { loginSchema, type LoginInput } from "@/lib/api/schemas";
import { loginAction } from "../actions";
import { routes } from "@/lib/routes";

export function LoginForm({ next, expired }: { next: string; expired?: boolean }) {
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState<string | null>(
    expired ? "Your session expired. Please log in again." : null,
  );
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { next } });

  const onSubmit = async (input: LoginInput) => {
    setMessage(null);
    let err;
    try {
      err = await loginAction(input); // redirects on success
    } catch (error) {
      unstable_rethrow(error);
      setMessage(NETWORK_ERROR_MESSAGE);
      return;
    }
    if (err) {
      setMessage(err.message);
      for (const [k, v] of Object.entries(err.fields ?? {}))
        setError(k as keyof LoginInput, { message: v });
    }
  };

  return (
    <form method="post" onSubmit={handleSubmit(onSubmit)} className="flex grow flex-col" noValidate>
      <input type="hidden" {...register("next")} />
      <div className="flex grow flex-col gap-[18px] px-6">
        {message ? <Alert message={message} /> : null}
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          error={errors.email?.message}
          {...register("email")}
        />
        <Field
          label="Password"
          type={show ? "text" : "password"}
          autoComplete="current-password"
          error={errors.password?.message}
          trailing={<ShowButton shown={show} onClick={() => setShow((s) => !s)} />}
          {...register("password")}
        />
        <Link
          href={routes.forgot}
          className="-mt-2.5 flex h-11 items-center text-[15px] font-semibold text-plum"
        >
          Forgot your password?
        </Link>
      </div>
      <Bottom>
        <Button type="submit" loading={isSubmitting}>
          Log in
        </Button>
        <LinkButton
          href={
            next === "/" ? routes.register : `${routes.register}?next=${encodeURIComponent(next)}`
          }
          variant="text"
        >
          Create an account instead
        </LinkButton>
      </Bottom>
    </form>
  );
}
