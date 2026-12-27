import React, { useEffect, useState } from 'react';
import { Alert, View, RefreshControl, ScrollView } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingView,
  Notice,
  PageHeader,
  Segmented,
  Sheet,
  TextField,
  colors,
  spacing
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useResource } from '../../hooks/useResource';
import { errorMessage, inventoryApi } from '../../api/api';
import type { AppStackParamList } from '../../navigation/types';
import type { DamageReport, ReviewSummary, StockRequest } from '../../types';
import { ReviewCard } from './ProductDetailScreen';

type Props = NativeStackScreenProps<AppStackParamList, 'InventoryRequests'>;
type Tab = 'stock' | 'damage';
type StatusFilter = 'pending' | 'approved' | 'rejected' | 'all';
type Scope = 'all' | 'mine';

export function InventoryRequestsScreen({ navigation, route }: Props) {
  const { hasPerm } = useAuth();
  const canApprove = hasPerm('inventory.approve');
  const canRequest = hasPerm('inventory.update');
  const [tab, setTab] = useState<Tab>(route.params?.initialTab || 'stock');
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [scope, setScope] = useState<Scope>(canApprove ? 'all' : 'mine');
  const activeScope: Scope = canApprove ? scope : 'mine';

  // Deep links from notifications can change the requested tab while this screen is already mounted.
  const incomingTab = route.params?.initialTab;
  useEffect(() => {
    if (incomingTab) {
      setTab(incomingTab);
      setStatus('pending');
    }
  }, [incomingTab]);

  const key = `${tab}|${status}|${activeScope}`;
  const res = useResource(async () => {
    const params = { scope: activeScope, status };
    if (tab === 'stock') {
      const r = await inventoryApi.stockRequests(params);
      return {
        key,
        items: r.requests as (StockRequest | DamageReport)[],
        summary: r.summary as ReviewSummary,
        scope: r.scope
      };
    }
    const r = await inventoryApi.damageReports(params);
    return {
      key,
      items: r.reports as (StockRequest | DamageReport)[],
      summary: r.summary as ReviewSummary,
      scope: r.scope
    };
  }, [key]);
  const data = res.data && res.data.key === key ? res.data : null;

  const [review, setReview] = useState<{
    kind: Tab;
    id: string;
    decision: 'approved' | 'rejected';
    label: string;
  } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const openReview = (kind: Tab, item: StockRequest | DamageReport, decision: 'approved' | 'rejected') => {
    setNote('');
    setSheetError(null);
    setReview({ kind, id: item.id, decision, label: `${item.productName} (${item.size} / ${item.color})` });
  };

  const submitDecision = async () => {
    if (!review || busy) return;
    setBusy(true);
    setSheetError(null);
    try {
      if (review.kind === 'stock') {
        await inventoryApi.decideStockRequest(review.id, review.decision, note.trim() || undefined);
      } else {
        await inventoryApi.decideDamageReport(review.id, review.decision, note.trim() || undefined);
      }
      const approved = review.decision === 'approved';
      const kind = review.kind;
      setReview(null);
      Alert.alert(
        approved ? 'Approved' : 'Rejected',
        kind === 'stock'
          ? approved
            ? 'Stock has been updated and the requester notified.'
            : 'The stock request was rejected and the requester notified.'
          : approved
            ? 'Damaged units were written off and stock reduced.'
            : 'The damage report was rejected and the reporter notified.'
      );
      await res.reload();
    } catch (err) {
      setSheetError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const summary = data?.summary;
  const items = data?.items || [];

  const statusOptions = [
    { label: 'Pending', value: 'pending', count: summary?.pending ?? 0 },
    { label: 'Approved', value: 'approved', count: summary?.approved ?? 0 },
    { label: 'Rejected', value: 'rejected', count: summary?.rejected ?? 0 },
    { label: 'All', value: 'all', count: summary ? summary.pending + summary.approved + summary.rejected : 0 }
  ];

  const isStockTab = tab === 'stock';

  return (
    <>
      <View style={{ flex: 1, backgroundColor: colors.ivory }}>
        <PageHeader
          eyebrow="Inventory workflow"
          title={canApprove ? 'Requests & approvals' : canRequest ? 'My inventory requests' : 'Stock & damage requests'}
          subtitle={
            canApprove
              ? 'Review stock updates and damage reports. You cannot review your own submissions.'
              : canRequest
                ? 'Track the stock updates and damage reports you have sent for approval.'
                : 'View stock update requests and damage reports raised by the team.'
          }
          onBack={() => navigation.goBack()}
        />
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 40 }}
          refreshControl={
            <RefreshControl
              refreshing={res.refreshing}
              onRefresh={res.refresh}
              tintColor={colors.goldDeep}
              colors={[colors.goldDeep]}
              progressBackgroundColor={colors.paper}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          <Segmented
            options={[
              { label: 'Stock updates', value: 'stock' },
              { label: 'Damage reports', value: 'damage' }
            ]}
            value={tab}
            onChange={(v) => {
              setTab(v as Tab);
              setStatus('pending');
            }}
            style={{ marginBottom: spacing.sm }}
          />
          {canApprove ? (
            <Segmented
              options={[
                { label: 'All requests', value: 'all' },
                { label: 'Submitted by me', value: 'mine' }
              ]}
              value={activeScope}
              onChange={(v) => setScope(v as Scope)}
              style={{ marginBottom: spacing.sm }}
            />
          ) : null}
          <Segmented
            options={statusOptions}
            value={status}
            onChange={(v) => setStatus(v as StatusFilter)}
            style={{ marginBottom: spacing.lg }}
          />

          {res.loading && !data ? (
            <Card>
              <LoadingView label="Loading requests…" />
            </Card>
          ) : res.error && !data ? (
            <ErrorBanner message={res.error} onRetry={res.reload} />
          ) : (
            <>
              {res.error ? (
                <View style={{ marginBottom: spacing.md }}>
                  <ErrorBanner message={res.error} onRetry={res.reload} />
                </View>
              ) : null}

              {data && data.scope !== activeScope ? (
                <Notice
                  tone="warning"
                  icon="information-circle-outline"
                  message="This list may be out of date. Pull down to refresh."
                  style={{ marginBottom: spacing.md }}
                />
              ) : null}

              {items.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={isStockTab ? 'swap-vertical-outline' : 'warning-outline'}
                    title={
                      status === 'pending'
                        ? isStockTab
                          ? 'No pending stock requests'
                          : 'No pending damage reports'
                        : `No ${status === 'all' ? '' : `${status} `}${isStockTab ? 'stock requests' : 'damage reports'}`
                    }
                    message={
                      isStockTab
                        ? 'Stock update requests are raised from a product page when a variant needs correcting.'
                        : 'Damage reports are raised from a product page when units are damaged.'
                    }
                  />
                </Card>
              ) : (
                items.map((item) => (
                  <ReviewCard
                    key={item.id}
                    item={item}
                    onReview={(decision) => openReview(tab, item, decision)}
                    onOpenProduct={() => navigation.navigate('ProductDetail', { productId: item.productId })}
                  />
                ))
              )}

              <AppText variant="tiny" color={colors.mutedLight} align="center" style={{ marginTop: 6 }}>
                {isStockTab
                  ? 'Approved stock requests set the variant stock to the requested quantity immediately.'
                  : 'Approved damage reports write off units and reduce variant stock immediately.'}
              </AppText>
            </>
          )}
        </ScrollView>
      </View>

      <Sheet
        visible={review !== null}
        title={
          review
            ? review.decision === 'approved'
              ? review.kind === 'stock'
                ? 'Approve stock update'
                : 'Approve damage write-off'
              : review.kind === 'stock'
                ? 'Reject stock update'
                : 'Reject damage report'
            : ''
        }
        subtitle={review?.label}
        onClose={() => {
          if (!busy) setReview(null);
        }}
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Cancel" onPress={() => setReview(null)} variant="ghost" disabled={busy} style={{ flex: 1 }} />
            <Button
              label={review?.decision === 'approved' ? 'Confirm approval' : 'Confirm rejection'}
              onPress={submitDecision}
              variant={review?.decision === 'approved' ? 'success' : 'danger'}
              loading={busy}
              style={{ flex: 1.3 }}
            />
          </View>
        }
      >
        {review ? (
          <View>
            <View
              style={{
                backgroundColor: review.decision === 'approved' ? colors.successBg : colors.dangerBg,
                borderRadius: 14,
                padding: 12,
                marginBottom: spacing.md
              }}
            >
              <AppText variant="small" style={{ color: review.decision === 'approved' ? colors.success : colors.danger }}>
                {review.kind === 'stock'
                  ? review.decision === 'approved'
                    ? 'Approving immediately sets the variant stock to the requested quantity.'
                    : 'Rejecting leaves stock unchanged. The employee can raise a new request later.'
                  : review.decision === 'approved'
                    ? 'Approving writes off these units and reduces stock immediately.'
                    : 'Rejecting leaves stock unchanged.'}
              </AppText>
            </View>
            {sheetError ? (
              <Notice tone="danger" icon="alert-circle-outline" message={sheetError} style={{ marginBottom: spacing.md }} />
            ) : null}
            <TextField
              label="Note (optional)"
              value={note}
              onChangeText={setNote}
              placeholder="Shared with the employee in their notification"
              multiline
              maxLength={300}
            />
            <AppText variant="tiny" color={colors.muted}>
              The employee who submitted this request is notified as soon as you decide.
            </AppText>
          </View>
        ) : null}
      </Sheet>
    </>
  );
}
