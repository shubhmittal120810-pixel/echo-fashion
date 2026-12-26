import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, Body, Button, Card, Notice, PageHeader, TextField, colors, spacing } from '../../components/ui';
import { authApi, errorMessage } from '../../api/api';
import type { AuthStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

const STEPS = [
  { n: '01', title: 'Send a reset request', text: 'Enter your Employee ID. Your administrator is notified — we never reveal whether an ID exists.' },
  { n: '02', title: 'Collect your one-time code', text: 'Your Owner or administrator issues a 10-character code valid for 30 minutes and shares it with you privately.' },
  { n: '03', title: 'Choose a new password', text: 'Enter the code with a new password. All old sessions are signed out immediately.' }
];

export function ForgotPasswordScreen({ navigation }: Props) {
  const [employeeId, setEmployeeId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!employeeId.trim()) {
      setError('Enter your Employee ID.');
      return;
    }
    setBusy(true);
    try {
      const res = await authApi.forgotPassword(employeeId.trim().toUpperCase());
      setMessage(res.message || 'Your request has been sent to your administrator.');
      setSentTo(employeeId.trim().toUpperCase());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      <PageHeader
        eyebrow="Account recovery"
        title="Forgot password"
        subtitle="Reset access with a one-time code issued by your administrator."
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 36 }} keyboardShouldPersistTaps="handled">
        <Body>
          <Card style={{ marginBottom: spacing.lg }}>
            <AppText variant="caption" color={colors.goldDeep} style={{ marginBottom: 10 }}>
              How it works
            </AppText>
            {STEPS.map((step, index) => (
              <View key={step.n} style={{ flexDirection: 'row', marginBottom: index === STEPS.length - 1 ? 0 : 14 }}>
                <AppText style={{ fontFamily: 'BodoniModa_600SemiBold', fontSize: 20, color: colors.goldDeep, width: 36 }}>{step.n}</AppText>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodySemi">{step.title}</AppText>
                  <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                    {step.text}
                  </AppText>
                </View>
              </View>
            ))}
          </Card>

          {sentTo ? (
            <>
              <Notice
                tone="success"
                icon="checkmark-circle-outline"
                title="Request sent"
                message={message || 'Your administrator has been notified.'}
                style={{ marginBottom: spacing.lg }}
              />
              <Button
                label="I have a reset code"
                onPress={() => navigation.navigate('ResetPassword', { employeeId: sentTo })}
                icon="key-outline"
              />
              <Button label="Back to sign in" onPress={() => navigation.goBack()} variant="ghost" style={{ marginTop: 10 }} />
            </>
          ) : (
            <>
              {error ? <Notice tone="danger" icon="alert-circle-outline" message={error} style={{ marginBottom: spacing.lg }} /> : null}
              <TextField
                label="Employee ID"
                placeholder="e.g. ECHO-0001"
                value={employeeId}
                onChangeText={(v) => setEmployeeId(v.toUpperCase())}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="send"
                onSubmitEditing={submit}
                containerStyle={{ marginBottom: spacing.md }}
              />
              <Button label="Send reset request" onPress={submit} loading={busy} icon="paper-plane-outline" />
              <Button label="I already have a code" onPress={() => navigation.navigate('ResetPassword', { employeeId })} variant="ghost" style={{ marginTop: 10 }} />
            </>
          )}
        </Body>
      </ScrollView>
    </View>
  );
}
