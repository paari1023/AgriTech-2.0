'use client';

import Link from 'next/link';
import { ArrowUpRight, Bell, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui';
import { useDashboardSession } from '@/lib/dashboard-session';
import { useLogout } from '../api/hooks';
import { roleLabels } from '../constants';

export type AccountSettingsViewProps = {
  onLogout?: () => void | Promise<void>;
};

export function AccountSettingsView({ onLogout }: AccountSettingsViewProps) {
  const session = useDashboardSession();
  const logoutMutation = useLogout();

  const user = session?.user ?? null;
  const activeRole = session?.activeRole;
  const workspaceQuery = activeRole ? `?workspace=${encodeURIComponent(activeRole)}` : '';

  async function handleLogout() {
    if (onLogout) {
      await onLogout();
      return;
    }
    await logoutMutation.mutateAsync();
    window.location.replace('/login');
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <Card className="rounded-[22px] border-[rgb(9_59_24_/_10%)] bg-[#fffdf5] shadow-[0_8px_24px_rgb(52_43_23_/_4%)]">
        <CardHeader className="border-[rgb(9_59_24_/_8%)] px-6 py-5">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e7f1e9] text-[#093B18]"
            >
              <UserRound size={18} />
            </span>
            <div>
              <CardTitle className="font-[var(--font-editorial),Fraunces,Georgia,serif] text-lg font-semibold text-[#093B18]">
                Account &amp; Profile
              </CardTitle>
              <CardDescription className="text-[#556358]">
                Manage your personal information and active workspace details.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="m-0 text-sm font-semibold text-[#093B18]">
              {user?.name || 'Authenticated User'}
            </p>
            <p className="m-0 text-xs text-[#556358]">
              {user?.mobile || 'No phone number'}
              {user?.email ? ` · ${user.email}` : ''}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {activeRole ? (
                <Badge variant="default">
                  {roleLabels[activeRole] ?? activeRole.replaceAll('_', ' ')}
                </Badge>
              ) : null}
              {user?.status ? (
                <Badge variant={user.status === 'active' ? 'success' : 'neutral'}>
                  {user.status.charAt(0).toUpperCase() + user.status.slice(1)}
                </Badge>
              ) : null}
            </div>
          </div>
          <Link
            href={`/dashboard/identity${workspaceQuery}`}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[#093b18]/20 bg-[#fffdf8] px-5 text-sm font-medium text-[#093B18] transition-colors hover:border-[#093b18] hover:bg-[#f3efe3]"
          >
            <span>Edit Profile</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </CardContent>
      </Card>

      <Card className="rounded-[22px] border-[rgb(9_59_24_/_10%)] bg-[#fffdf5] shadow-[0_8px_24px_rgb(52_43_23_/_4%)]">
        <CardHeader className="border-[rgb(9_59_24_/_8%)] px-6 py-5">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e7f1e9] text-[#093B18]"
            >
              <Bell size={18} />
            </span>
            <div>
              <CardTitle className="font-[var(--font-editorial),Fraunces,Georgia,serif] text-lg font-semibold text-[#093B18]">
                Notifications &amp; Alerts
              </CardTitle>
              <CardDescription className="text-[#556358]">
                Review updates for orders, bids, listings, deliveries, reviews, and disputes.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="m-0 text-sm text-[#4a5d4e]">
            In-app notifications stay synced with your account across all AgriTech workspaces.
          </p>
          <Link
            href={`/dashboard/notifications${workspaceQuery}`}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-[#093b18]/20 bg-[#fffdf8] px-5 text-sm font-medium text-[#093B18] transition-colors hover:border-[#093b18] hover:bg-[#f3efe3]"
          >
            <span>View Notifications</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </CardContent>
      </Card>

      <Card className="rounded-[22px] border-[rgb(9_59_24_/_10%)] bg-[#fffdf5] shadow-[0_8px_24px_rgb(52_43_23_/_4%)]">
        <CardHeader className="border-[rgb(9_59_24_/_8%)] px-6 py-5">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e7f1e9] text-[#093B18]"
            >
              <ShieldCheck size={18} />
            </span>
            <div>
              <CardTitle className="font-[var(--font-editorial),Fraunces,Georgia,serif] text-lg font-semibold text-[#093B18]">
                Session &amp; Security
              </CardTitle>
              <CardDescription className="text-[#556358]">
                Sign out securely from this device or return to the public website.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[#093b18]/20 bg-[#fffdf8] px-5 text-sm font-medium text-[#093B18] transition-colors hover:border-[#093b18] hover:bg-[#f3efe3]"
          >
            <span>Back to public website</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>

          <Button
            type="button"
            variant="danger"
            className="rounded-full px-5"
            isLoading={logoutMutation.isPending}
            loadingText="Logging out…"
            leftIcon={<LogOut size={15} aria-hidden="true" />}
            onClick={() => void handleLogout()}
          >
            Log Out
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
