import React, { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppText,
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingView,
  Notice,
  PageHeader,
  Segmented,
  Sheet,
  TonePill,
  colors,
  fonts,
  radii,
  spacing,
  type IoniconName
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import { adminApi, errorMessage } from '../../api/api';
import type { PasswordResetItem, ResetCodeResponse } from '../../types';
import { formatDateTime, formatRelative } from '../../utils/format';
import { statusLabel, type Tone } from '../../utils/status';

function resetTone(status: PasswordResetItem['status']): Tone {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'code_issued':
      return 'info';
    case 'completed':
      return 'success';
    default:
      return 'neutral';
  }
}

export function PasswordResetsScreen() {
  const nav = useAppNav();
  const { hasPerm } = useAuth();
  const canManage = hasPerm('employees.manage');
  const [tab, setTab] = useState<'open' | 'history'>('open');
  const res = useResource(() => adminApi.passwordResets(tab), [tab]);
  const [issuingId, setIssuingId] = useState<string | null>(null);
  const [issued, setIssued] = useState<ResetCodeResponse | null>(null);

  const requests = res.data?.requests || [];

  const confirmIssue = (item: PasswordResetItem) => {
    if (issuingId) return;
    Alert.alert(
      item.status === 'code_issued' ? 'Issue a new code?' : 'Issue a one-time code?',
      `Share the code privately with ${item.employeeName} (${item.employeeId}). It expires in 30 minutes, works once, and any previous code stops working.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Issue code',
          onPress: async () => {
            setIssuingId(item.id);
            try {
              const result = await adminApi.issueResetCode(item.id);
              setIssued(result);
              await res.reload();
            } catch (err) {
              Alert.alert('Password reset', errorMessage(err));
            } finally {
              setIssuingId(null);
            }
          }
        }
      ]
    );
  };

  const openCount = tab === 'open' ? requests.length : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.ink }}>
      <PageHeader
        eyebrow="Account recovery"
        title="Password resets"
        subtitle="Issue one-time codes when an employee forgets their password."
        onBack={() => nav.goBack()}
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ivory }}
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={res.refresh}
            tintColor={colors.goldDeep}
            colors={[colors.goldDeep]}
            progressBackgroundColor={colors.paper}
          />
        }
      >
        {!canManage ? (
          <Notice
            tone="warning"
            icon="lock-closed-outline"
            title="Administrator access only"
            message="Only the Owner or HR Manager can view reset requests and issue one-time codes. If you forgot your password, ask an administrator for help."
          />
        ) : (
          <>
            <Segmented
              options={[
                { label: 'Open requests', value: 'open', count: openCount ?? undefined },
                { label: 'History', value: 'history' }
              ]}
              value={tab}
              onChange={(v) => setTab(v as 'open' | 'history')}
              style={{ marginBottom: spacing.md }}
            />

            <Notice
              tone="info"
              icon="information-circle-outline"
              message="Employee opens the sign-in screen → Forgot password → Send reset request. Then you issue a code here and share it privately. They tap “I have a reset code” to choose a new password."
              style={{ marginBottom: spacing.lg }}
            />

            {res.loading && !res.data ? (
              <Card>
                <LoadingView label="Loading reset requests…" />
              </Card>
            ) : res.error && !res.data ? (
              <ErrorBanner message={res.error} onRetry={res.reload} />
            ) : (
              <>
                {res.error ? (
                  <View style={{ marginBottom: spacing.md }}>
                    <ErrorBanner message={res.error} onRetry={res.reload} />
                  </View>
                ) : null}

                {requests.length === 0 ? (
                  <Card>
                    <EmptyState
                      icon="key-outline"
                      title={tab === 'open' ? 'No open reset requests' : 'No past reset requests'}
                      message={
                        tab === 'open'
                          ? 'When an employee requests a password reset from the sign-in screen, it will appear here and you will be notified.'
                          : 'Completed and closed requests will be listed here.'
                      }
                    />
                  </Card>
                ) : (
                  requests.map((item) => {
                    const isOpen = item.status === 'pending' || item.status === 'code_issued';
                    const expired = item.codeExpiresAt ? new Date(item.codeExpiresAt).getTime() <= Date.now() : false;
                    return (
                      <Card key={item.id} style={{ marginBottom: spacing.md }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <Avatar name={item.employeeName} size={42} tone={isOpen ? 'ink' : 'soft'} />
                          <View style={{ flex: 1, marginLeft: 12, paddingRight: 8 }}>
                            <AppText variant="bodySemi" numberOfLines={1}>
                              {item.employeeName}
                            </AppText>
                            <AppText variant="small" color={colors.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                              {item.employeeId} · {statusLabel(item.employeeRole)}
                            </AppText>
                          </View>
                          <TonePill label={statusLabel(item.status)} tone={resetTone(item.status)} />
                        </View>

                        <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 12 }} />

                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                          <MetaChip icon="time-outline" text={`Requested ${formatRelative(item.requestedAt)}`} />
                          {item.status === 'code_issued' && item.codeExpiresAt ? (
                            <MetaChip
                              icon="hourglass-outline"
                              text={expired ? `Code expired ${formatRelative(item.codeExpiresAt)}` : `Code expires ${formatDateTime(item.codeExpiresAt)}`}
                              tone={expired ? 'danger' : 'info'}
                            />
                          ) : null}
                          {item.status === 'completed' && item.resolvedAt ? (
                            <MetaChip icon="checkmark-circle-outline" text={`Completed ${formatRelative(item.resolvedAt)}`} tone="success" />
                          ) : null}
                          {item.status === 'cancelled' && item.resolvedAt ? (
                            <MetaChip icon="close-circle-outline" text={`Closed ${formatRelative(item.resolvedAt)}`} />
                          ) : null}
                          {item.attempts > 0 ? <MetaChip icon="warning-outline" text={`${item.attempts} failed attempt${item.attempts === 1 ? '' : 's'}`} tone="warning" /> : null}
                          {!item.employeeActive ? <MetaChip icon="ban-outline" text="Account deactivated" tone="danger" /> : null}
                        </View>

                        {isOpen ? (
                          !item.employeeActive ? (
                            <Notice
                              tone="danger"
                              icon="ban-outline"
                              message="This account is deactivated. Reactivate the employee in Employees before issuing a reset code."
                            />
                          ) : (
                            <>
                              <AppText variant="small" color={colors.muted} style={{ marginBottom: 10 }}>
                                Requested {formatDateTime(item.requestedAt)} IST
                              </AppText>
                              <Button
                                label={item.status === 'code_issued' ? 'Issue a new code' : 'Issue one-time code'}
                                onPress={() => confirmIssue(item)}
                                variant="primary"
                                icon="key-outline"
                                loading={issuingId === item.id}
                                disabled={issuingId !== null && issuingId !== item.id}
                              />
                            </>
                          )
                        ) : (
                          <AppText variant="small" color={colors.muted}>
                            Requested {formatDateTime(item.requestedAt)}
                            {item.resolvedAt ? ` · Closed ${formatDateTime(item.resolvedAt)}` : ''}
                          </AppText>
                        )}
                      </Card>
                    );
                  })
                )}
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* One-time code sheet */}
      <Sheet
        visible={Boolean(issued)}
        title="One-time reset code"
        subtitle={issued ? `${issued.employeeName} · ${issued.employeeId}` : undefined}
        onClose={() => setIssued(null)}
        footer={<Button label="Done" onPress={() => setIssued(null)} variant="primary" />}
      >
        {issued ? (
          <>
            <Notice
              tone="warning"
              icon="eye-outline"
              message="Share this code privately with the employee. It works once, for a single password reset, and stops working after the expiry time."
              style={{ marginBottom: spacing.md }}
            />
            <View style={{ backgroundColor: colors.ink, borderRadius: radii.lg, padding: 20, alignItems: 'center', marginBottom: spacing.md }}>
              <AppText variant="caption" color={colors.gold} style={{ marginBottom: 8 }}>
                Reset code
              </AppText>
              <AppText
                color={colors.onDark}
                selectable
                style={{ fontFamily: fonts.sansBold, fontSize: 28, lineHeight: 36, letterSpacing: 4 }}
              >
                {issued.code}
              </AppText>
              <AppText variant="small" color={colors.onDarkMuted} style={{ marginTop: 10 }}>
                Expires {formatDateTime(issued.expiresAt)} IST
              </AppText>
            </View>
            <AppText variant="small" color={colors.muted} style={{ marginBottom: spacing.sm }}>
              Press and hold the code to copy it. Tell the employee to open ÉCHO Employee → Forgot password → “I already have a code”,
              enter the code with a new password, then sign in.
            </AppText>
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function MetaChip({ icon, text, tone = 'neutral' }: { icon: IoniconName; text: string; tone?: Tone }) {
  const map: Record<string, { bg: string; fg: string }> = {
    neutral: { bg: colors.paperTint, fg: colors.textSoft },
    info: { bg: colors.infoBg, fg: colors.info },
    success: { bg: colors.successBg, fg: colors.success },
    warning: { bg: colors.warningBg, fg: colors.warning },
    danger: { bg: colors.dangerBg, fg: colors.danger }
  };
  const palette = map[tone] || map.neutral;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: palette.bg }}>
      <Ionicons name={icon} size={12} color={palette.fg} style={{ marginRight: 4 }} />
      <AppText variant="tiny" color={palette.fg} style={{ fontFamily: fonts.sansSemi }}>
        {text}
      </AppText>
    </View>
  );
}
