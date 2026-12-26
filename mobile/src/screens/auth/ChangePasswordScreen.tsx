import React, { useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Body, Button, Card, Notice, PageHeader, PasswordField, colors, fonts, spacing } from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { errorMessage } from '../../api/api';

interface Props {
  forced?: boolean;
  onDone?: () => void;
  onCancel?: () => void;
}

export function ChangePasswordScreen({ forced = false, onDone, onCancel }: Props) {
  const { employee, changePassword, logout } = useAuth();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!current) return setError('Enter your current or temporary password.');
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) {
      return setError('New password must be at least 8 characters and include a letter and a number.');
    }
    if (next !== confirm) return setError('The two new passwords do not match.');
    if (next === current) return setError('Your new password must be different from your current password.');
    setBusy(true);
    try {
      const message = await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      Alert.alert('Password updated', message || 'Your password has been changed.', [
        { text: 'Done', onPress: () => onDone?.() }
      ]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const form = (
    <>
      {error ? <Notice tone="danger" icon="alert-circle-outline" message={error} style={{ marginBottom: spacing.lg }} /> : null}
      <PasswordField
        label={forced ? 'Temporary password' : 'Current password'}
        placeholder={forced ? 'The password you signed in with' : 'Your current password'}
        value={current}
        onChangeText={setCurrent}
        dark={forced}
      />
      <PasswordField
        label="New password"
        placeholder="At least 8 characters"
        value={next}
        onChangeText={setNext}
        dark={forced}
        hint="Minimum 8 characters, including at least one letter and one number."
      />
      <PasswordField
        label="Confirm new password"
        placeholder="Re-enter new password"
        value={confirm}
        onChangeText={setConfirm}
        dark={forced}
      />
      <Button
        label={forced ? 'Save password & continue' : 'Update password'}
        onPress={submit}
        variant={forced ? 'gold' : 'primary'}
        size="lg"
        loading={busy}
        icon="shield-checkmark-outline"
        style={{ marginTop: spacing.sm }}
      />
    </>
  );

  if (forced) {
    return (
      <LinearGradient colors={['#09090A', '#151517', '#0B0B0C']} style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={{
              flexGrow: 1,
              paddingHorizontal: 24,
              paddingTop: insets.top + 28,
              paddingBottom: insets.bottom + 28
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={{ alignItems: 'center', marginBottom: 22 }}>
              <Image source={require('../../../assets/logo.png')} style={{ width: 72, height: 72, marginBottom: 12 }} resizeMode="contain" />
              <AppText variant="caption" color={colors.gold} style={{ marginBottom: 6 }}>
                First sign-in security
              </AppText>
              <AppText style={{ fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: colors.onDark, textAlign: 'center' }}>
                Choose your password
              </AppText>
              <AppText variant="small" color={colors.onDarkMuted} align="center" style={{ marginTop: 8, maxWidth: 300 }}>
                {employee ? `${employee.name} · ${employee.employeeId}` : ''}
                {'\n'}Your administrator issued a temporary password. Set a personal one to open your workspace.
              </AppText>
            </View>
            <View
              style={{
                backgroundColor: 'rgba(244, 239, 230, 0.045)',
                borderWidth: 1,
                borderColor: 'rgba(244, 239, 230, 0.12)',
                borderRadius: 24,
                padding: 20
              }}
            >
              {form}
            </View>
            <Button
              label="Sign out"
              onPress={() => {
                void logout();
              }}
              variant="ghostLight"
              style={{ marginTop: 14 }}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      <PageHeader
        eyebrow="Profile & security"
        title="Change password"
        subtitle="Other devices are signed out as soon as your password changes."
        onBack={onCancel}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 36 }} keyboardShouldPersistTaps="handled">
        <Body>
          <Card>{form}</Card>
        </Body>
      </ScrollView>
    </View>
  );
}
