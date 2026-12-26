import React, { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, Body, Button, Card, Notice, PageHeader, PasswordField, TextField, colors, spacing } from '../../components/ui';
import { authApi, errorMessage } from '../../api/api';
import type { AuthStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'ResetPassword'>;

export function ResetPasswordScreen({ navigation, route }: Props) {
  const [employeeId, setEmployeeId] = useState(route.params?.employeeId || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!employeeId.trim()) return setError('Enter your Employee ID.');
    if (code.trim().length < 6) return setError('Enter the one-time reset code from your administrator.');
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return setError('New password must be at least 8 characters and include a letter and a number.');
    }
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      const res = await authApi.resetPassword(employeeId.trim().toUpperCase(), code.trim().toUpperCase(), password);
      Alert.alert('Password updated', res.message || 'Sign in with your new password.', [
        { text: 'Sign in', onPress: () => navigation.popToTop() }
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
        eyebrow="Account recovery"
        title="Reset password"
        subtitle="Use the one-time code from your administrator to set a new password."
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 36 }} keyboardShouldPersistTaps="handled">
        <Body>
          {error ? <Notice tone="danger" icon="alert-circle-outline" message={error} style={{ marginBottom: spacing.lg }} /> : null}
          <Card>
            <TextField
              label="Employee ID"
              placeholder="ECHO-0001"
              value={employeeId}
              onChangeText={(v) => setEmployeeId(v.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <TextField
              label="One-time reset code"
              placeholder="10-character code"
              value={code}
              onChangeText={(v) => setCode(v.toUpperCase().replace(/\s/g, ''))}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={16}
              hint="Codes expire 30 minutes after they are issued."
            />
            <PasswordField label="New password" placeholder="At least 8 characters" value={password} onChangeText={setPassword} />
            <PasswordField
              label="Confirm new password"
              placeholder="Re-enter new password"
              value={confirm}
              onChangeText={setConfirm}
              containerStyle={{ marginBottom: 4 }}
            />
          </Card>
          <AppText variant="small" color={colors.muted} style={{ marginTop: spacing.md, marginBottom: spacing.lg }}>
            Use at least 8 characters with a mix of letters and numbers. Resetting signs out every device.
          </AppText>
          <Button label="Set new password" onPress={submit} loading={busy} icon="shield-checkmark-outline" />
          <Button label="Back to sign in" onPress={() => navigation.popToTop()} variant="ghost" style={{ marginTop: 10 }} />
        </Body>
      </ScrollView>
    </View>
  );
}
