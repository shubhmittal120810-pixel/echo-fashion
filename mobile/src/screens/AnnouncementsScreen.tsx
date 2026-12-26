import React, { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingView,
  PageHeader,
  TonePill,
  colors,
  spacing
} from '../components/ui';
import { useAuth } from '../auth/AuthContext';
import { useAppNav } from '../navigation/useAppNav';
import { useResource } from '../hooks/useResource';
import { announcementsApi, errorMessage } from '../api/api';
import type { Announcement } from '../types';
import { formatDateTime, formatRelative } from '../utils/format';
import { statusLabel, type Tone } from '../utils/status';

function priorityTone(priority: Announcement['priority']): Tone {
  if (priority === 'urgent') return 'danger';
  if (priority === 'important') return 'gold';
  return 'neutral';
}

export function AnnouncementsScreen() {
  const nav = useAppNav();
  const { hasPerm } = useAuth();
  const canPublish = hasPerm('announcements.publish');
  const res = useResource(() => announcementsApi.list(), []);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const list = res.data?.announcements || [];

  const archive = (a: Announcement) => {
    Alert.alert('Archive announcement?', `“${a.title}” will be removed from the announcements board and the home screen.`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Archive',
        style: 'destructive',
        onPress: async () => {
          setArchivingId(a.id);
          try {
            await announcementsApi.archive(a.id);
            await res.reload();
          } catch (err) {
            Alert.alert('Announcements', errorMessage(err));
          } finally {
            setArchivingId(null);
          }
        }
      }
    ]);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.ink }}
      contentContainerStyle={{ flexGrow: 1, backgroundColor: colors.ink }}
      refreshControl={
        <RefreshControl
          refreshing={res.refreshing}
          onRefresh={res.refresh}
          tintColor={colors.gold}
          colors={[colors.gold]}
          progressBackgroundColor={colors.inkSoft}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <PageHeader
        eyebrow="Team updates"
        title="Announcements"
        subtitle="Company-wide news, reminders and important notices."
        onBack={() => nav.goBack()}
        right={
          canPublish ? (
            <IconButton name="add" onPress={() => nav.navigate('AnnouncementCreate')} tone="gold" size={40} iconSize={22} accessibilityLabel="Post announcement" />
          ) : undefined
        }
      />
      <View
        style={{
          flexGrow: 1,
          backgroundColor: colors.ivory,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          paddingTop: 18,
          paddingHorizontal: 18,
          paddingBottom: 36
        }}
      >
        {res.loading && !res.data ? (
          <Card>
            <LoadingView label="Loading announcements…" />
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

            {list.length === 0 ? (
              <Card>
                <EmptyState
                  icon="megaphone-outline"
                  title="No announcements right now"
                  message={
                    canPublish
                      ? 'Share news, policy reminders or celebration notes with the whole team.'
                      : 'When the Owner or management posts an update it will appear here and on your home screen.'
                  }
                  actionLabel={canPublish ? 'Post an announcement' : undefined}
                  onAction={canPublish ? () => nav.navigate('AnnouncementCreate') : undefined}
                />
              </Card>
            ) : (
              list.map((a) => (
                <Card key={a.id} style={{ marginBottom: spacing.md }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                    <TonePill label={statusLabel(a.priority)} tone={priorityTone(a.priority)} icon={a.priority === 'urgent' ? 'alert-circle-outline' : undefined} />
                    <View style={{ flex: 1 }} />
                    <AppText variant="tiny" color={colors.mutedLight}>
                      {formatRelative(a.createdAt)}
                    </AppText>
                  </View>
                  <AppText variant="h3">{a.title}</AppText>
                  <AppText variant="body" color={colors.textSoft} style={{ marginTop: 8 }}>
                    {a.body}
                  </AppText>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
                    <Ionicons name="person-circle-outline" size={15} color={colors.goldDeep} style={{ marginRight: 5 }} />
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <AppText variant="tiny" color={colors.muted}>
                        {a.authorName} · {formatDateTime(a.createdAt)}
                        {a.expiresAt ? `\nExpires ${formatDateTime(a.expiresAt)}` : ''}
                      </AppText>
                    </View>
                    {canPublish ? (
                      <Button
                        label="Archive"
                        onPress={() => archive(a)}
                        variant="ghost"
                        size="sm"
                        icon="archive-outline"
                        loading={archivingId === a.id}
                        disabled={archivingId !== null && archivingId !== a.id}
                        fullWidth={false}
                      />
                    ) : null}
                  </View>
                </Card>
              ))
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}
