"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { User } from "@/lib/api/types";
import { MAX_PHOTO_BYTES, uploadPhoto } from "@/lib/api/upload";
import { untilAwake } from "@/lib/query/client";
import { keys } from "@/lib/query/keys";
import { coupleApi } from "./api";

// Same ten-megabyte cap Q-06 chose for memory photos (writes.ts), re-exported
// here so the profile screen doesn't reach across features for one constant.
export { MAX_PHOTO_BYTES };

/** Ask for permission, upload, then record it — the three steps only work together. */
async function putMyPhoto(photo: File): Promise<User> {
  const ticket = await coupleApi.photoTicket();
  await uploadPhoto(ticket, photo);
  return coupleApi.attachPhoto();
}

// The screen shows upload failures itself ("Photos aren't set up yet" or a
// generic retry), so both opt out of the global error toast. A File cannot
// survive the offline queue, so this is online-only like the memory photo writes.
export function useUploadMyPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: putMyPhoto,
    networkMode: "always",
    meta: { handlesError: true },
    onSuccess: (user) => {
      qc.setQueryData(keys.me, user);
      qc.invalidateQueries({ queryKey: keys.me });
      qc.invalidateQueries({ queryKey: keys.couple });
    },
  });
}
export function useRemoveMyPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.removePhoto,
    networkMode: "always",
    meta: { handlesError: true },
    onSuccess: (user) => {
      qc.setQueryData(keys.me, user);
      qc.invalidateQueries({ queryKey: keys.me });
      qc.invalidateQueries({ queryKey: keys.couple });
    },
  });
}

export const useMe = () => useQuery({ queryKey: keys.me, queryFn: coupleApi.me });
/** The app shell opens on this one, so it waits for a sleeping server to wake. */
export const useCouple = () =>
  useQuery({ queryKey: keys.couple, queryFn: coupleApi.couple, ...untilAwake });
export const useEndedCouples = () =>
  useQuery({ queryKey: keys.endedCouples, queryFn: coupleApi.endedCouples });

// Account and couple changes use networkMode "always": offline they fail with a
// message instead of pausing behind a spinner that never ends.

// Irreversible and starts a clock, so it's online-only (networkMode: always), not a resumable offline write.
export function useLeaveCouple() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.leaveCouple,
    networkMode: "always",
    meta: { handlesError: true },
    onSuccess: (ended) => {
      // Everything cached belonged to the ended space; drop rather than refetch (would mostly 404).
      qc.removeQueries();
      qc.setQueryData(keys.endedCouples, ended);
    },
  });
}

export function useCreateCouple() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.create,
    networkMode: "always",
    onSuccess: (c) => qc.setQueryData(keys.couple, c),
  });
}
// The join form shows a wrong code inline, so it opts out of the global error toast.
export function useJoinCouple() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.join,
    networkMode: "always",
    meta: { handlesError: true },
    onSuccess: (c) => qc.setQueryData(keys.couple, c),
  });
}
export function useOnboarding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.onboarding,
    networkMode: "always",
    onSuccess: (c) => qc.setQueryData(keys.couple, c),
  });
}
// The profile form maps field errors onto its inputs, so it opts out of the global error toast.
export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.updateMe,
    networkMode: "always",
    meta: { handlesError: true },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.me });
      qc.invalidateQueries({ queryKey: keys.couple });
    },
  });
}
// Shows "wrong password" / "email taken" on the form itself, so no global toast.
export function useChangeEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.changeEmail,
    networkMode: "always",
    meta: { handlesError: true },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.me });
      qc.invalidateQueries({ queryKey: keys.couple });
    },
  });
}
// The delete sheet shows a wrong confirmation or password on its input, so no global toast.
export const useDeleteAccount = () =>
  useMutation({
    mutationFn: coupleApi.deleteMe,
    networkMode: "always",
    meta: { handlesError: true },
  });
export const useChangePassword = () =>
  useMutation({
    mutationFn: coupleApi.changePassword,
    networkMode: "always",
    meta: { handlesError: true },
  });
export const useForgotPassword = () =>
  useMutation({
    mutationFn: coupleApi.forgotPassword,
    networkMode: "always",
    meta: { handlesError: true },
  });
export const useResetPassword = () =>
  useMutation({
    mutationFn: (v: { token: string; new_password: string }) =>
      coupleApi.resetPassword(v.token, v.new_password),
    networkMode: "always",
    meta: { handlesError: true },
  });

export function useRegenerateInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.regenerateInvite,
    networkMode: "always",
    onSuccess: (c) => qc.setQueryData(keys.couple, c),
  });
}
// The couple sheet saves the couple and your role; both answer with the whole couple.
export function useUpdateCouple() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.updateCouple,
    networkMode: "always",
    meta: { handlesError: true },
    onSuccess: (c) => qc.setQueryData(keys.couple, c),
  });
}
export function useUpdateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coupleApi.updateRole,
    networkMode: "always",
    meta: { handlesError: true },
    onSuccess: (c) => qc.setQueryData(keys.couple, c),
  });
}
