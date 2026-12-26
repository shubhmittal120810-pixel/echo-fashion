import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, Button, Notice, PasswordField, TextField, colors, fonts, radii, spacing } from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { errorMessage } from '../../api/api';
import type { AuthStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props) {
  const { login, notice, noticeTone, setNotice } = useAuth();
  const insets = useSafeAreaInsets();
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setError(null);
    setNotice(null);
    if (!employeeId.trim()) {
      setError('Enter your Employee ID.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setBusy(true);
    try {
      await login(employeeId, password);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <LinearGradient colors={['#09090A', '#141416', '#0B0B0C']} locations={[0, 0.55, 1]} style={styles.flex}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: 24,
            paddingTop: insets.top + 34,
            paddingBottom: insets.bottom + 28
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brandBlock}>
            <Image source={require('../../../assets/logo.png')} style={styles.logo} resizeMode="contain" />
            <AppText style={styles.brandWord}>ÉCHO</AppText>
            <AppText style={styles.brandSub}>EMPLOYEE</AppText>
            <AppText variant="italic" color={colors.onDarkMuted} style={{ marginTop: 10 }}>
              The private workspace for ÉCHO staff.
            </AppText>
          </View>

          <View style={styles.formCard}>
            <AppText variant="caption" color={colors.gold} style={{ marginBottom: 6 }}>
              Staff sign in
            </AppText>
            <AppText variant="h2" color={colors.onDark} style={{ marginBottom: 18 }}>
              Welcome back
            </AppText>

            {notice ? (
              <Notice
                tone={noticeTone === 'warning' ? 'warning' : 'info'}
                icon="information-circle-outline"
                message={notice}
                style={{ marginBottom: 16 }}
              />
            ) : null}
            {error ? (
              <Notice tone="danger" icon="alert-circle-outline" message={error} style={{ marginBottom: 16 }} />
            ) : null}

            <TextField
              label="Employee ID"
              dark
              placeholder="e.g. ECHO-0001"
              value={employeeId}
              onChangeText={(v) => setEmployeeId(v.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
              returnKeyType="next"
              containerStyle={{ marginBottom: spacing.lg }}
            />
            <PasswordField
              label="Password"
              dark
              placeholder="Your password"
              value={password}
              onChangeText={setPassword}
              autoComplete="password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={submit}
              containerStyle={{ marginBottom: spacing.md }}
            />

            <Pressable onPress={() => navigation.navigate('ForgotPassword')} hitSlop={8} style={styles.forgot}>
              <AppText variant="smallSemi" color={colors.goldLight}>
                Forgot password?
              </AppText>
            </Pressable>

            <Button label="Sign in" onPress={submit} variant="gold" size="lg" loading={busy} icon="log-in-outline" />

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <AppText variant="tiny" color={colors.onDarkMuted} style={{ letterSpacing: 1.4 }}>
                SECURE STAFF ACCESS
              </AppText>
              <View style={styles.dividerLine} />
            </View>

            <AppText variant="small" color={colors.onDarkMuted} align="center">
              Accounts are created by ÉCHO administrators only. There is no public sign-up.
            </AppText>
          </View>

          <View style={{ marginTop: 'auto', paddingTop: 28, alignItems: 'center' }}>
            <AppText variant="tiny" color="rgba(244, 239, 230, 0.45)" style={{ letterSpacing: 1.2 }}>
              ÉCHO FASHION · EMPLOYEE APP · v1.0.0
            </AppText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  brandBlock: { alignItems: 'center', marginBottom: 26 },
  logo: { width: 92, height: 92, marginBottom: 14 },
  brandWord: {
    fontFamily: fonts.serif,
    fontSize: 46,
    lineHeight: 52,
    letterSpacing: 8,
    color: colors.onDark,
    marginLeft: 8
  },
  brandSub: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    letterSpacing: 6,
    color: colors.gold,
    marginTop: 2,
    marginLeft: 6
  },
  formCard: {
    backgroundColor: 'rgba(244, 239, 230, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(244, 239, 230, 0.12)',
    borderRadius: radii.xl,
    padding: 20
  },
  forgot: { alignSelf: 'flex-end', marginBottom: 18, marginTop: -2 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 18, gap: 10 },
  dividerLine: { flex: 1, height: 1, backgroundColor: 'rgba(244, 239, 230, 0.12)' }
});
