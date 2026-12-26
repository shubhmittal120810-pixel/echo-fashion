import React, { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppText,
  Button,
  Card,
  Notice,
  PageHeader,
  SelectField,
  TextField,
  colors,
  spacing
} from '../components/ui';
import { announcementsApi, errorMessage } from '../api/api';
import type { AppStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'AnnouncementCreate'>;

const PRIORITY_OPTIONS = [
  { value: 'normal', label: 'Normal', sublabel: 'Routine update or reminder' },
  { value: 'important', label: 'Important', sublabel: 'Needs attention from everyone' },
  { value: 'urgent', label: 'Urgent', sublabel: 'Time-sensitive — act today' }
];

const EXPIRY_OPTIONS = [
  { value: 'never', label: 'Keep until archived', sublabel: 'No automatic expiry' },
  { value: '1', label: 'Hide after 1 day' },
  { value: '3', label: 'Hide after 3 days' },
  { value: '7', label: 'Hide after 7 days' },
  { value: '30', label: 'Hide after 30 days' }
];

export function AnnouncementCreateScreen({ navigation }: Props) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState('normal');
  const [expiry, setExpiry] = useState('7');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (title.trim().length < 3) return setError('Enter a title (at least 3 characters).');
    if (body.trim().length < 3) return setError('Write a message (at least 3 characters).');
    setBusy(true);
    try {
      const expiresAt = expiry === 'never' ? undefined : new Date(Date.now() + Number(expiry) * 24 * 60 * 60 * 1000).toISOString();
      const res = await announcementsApi.create({
        title: title.trim(),
        body: body.trim(),
        priority: priority as 'normal' | 'important' | 'urgent',
        expiresAt
      });
      Alert.alert('Announcement published', `“${res.announcement.title}” is live. Every active employee has been notified.`, [
        { text: 'Done', onPress: () => navigation.goBack() }
      ]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      <PageHeader
        eyebrow="Team updates"
        title="Post announcement"
        subtitle="Everyone active in the app gets a notification and sees it on the home screen."
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {error ? <Notice tone="danger" icon="alert-circle-outline" message={error} style={{ marginBottom: spacing.lg }} /> : null}

        <Card style={{ marginBottom: spacing.lg }}>
          <TextField
            label="Title"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Diwali dispatch cut-off timings"
            maxLength={120}
            autoCapitalize="sentences"
          />
          <TextField
            label="Message"
            value={body}
            onChangeText={setBody}
            placeholder="Write the announcement clearly. Include dates, timings and who it applies to."
            multiline
            maxLength={2000}
            style={{ minHeight: 140 }}
            hint={`${body.length}/2000 characters`}
          />
          <SelectField
            label="Priority"
            value={priority}
            options={PRIORITY_OPTIONS}
            onChange={setPriority}
            sheetTitle="Announcement priority"
          />
          <SelectField
            label="Visibility"
            value={expiry}
            options={EXPIRY_OPTIONS}
            onChange={setExpiry}
            sheetTitle="How long should it stay visible?"
          />
        </Card>

        <Button label="Publish announcement" onPress={submit} loading={busy} icon="megaphone-outline" size="lg" />
        <AppText variant="tiny" color={colors.muted} align="center" style={{ marginTop: 12 }}>
          You can archive an announcement at any time to remove it from the board.
        </AppText>
      </ScrollView>
    </View>
  );
}
