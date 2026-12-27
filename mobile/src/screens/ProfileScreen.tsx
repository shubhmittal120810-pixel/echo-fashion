import React, { useEffect } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppText,
  Avatar,
  Body,
  Button,
  Card,
  InfoRow,
  Notice,
  PageHeader,
  SectionTitle,
  TonePill,
  colors,
  spacing
} from '../components/ui';
import { useAuth } from '../auth/AuthContext';
import { useAppNav } from '../navigation/useAppNav';
import { formatDateTime } from '../utils/format';

export function ProfileScreen() {
  const nav = useAppNav();
  const { employee, expiresAt, refreshMe, logout } = useAuth();

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  if (!employee) return null;

  const confirmSignOut = () => {
    Alert.alert('Sign out?', 'You will need your Employee ID and password to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void logout() }
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.ink }}>
      <PageHeader
        eyebrow="Account"
        title="Profile & security"
        subtitle="Your staff identity, session and password."
        onBack={() => nav.goBack()}
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ivory }}
        contentContainerStyle={{ paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => void refreshMe()}
            tintColor={colors.goldDeep}
            colors={[colors.goldDeep]}
            progressBackgroundColor={colors.paper}
          />
        }
      >
        <Body>
          {/* Identity */}
          <Card style={{ alignItems: 'center', paddingVertical: 22, marginBottom: spacing.lg }}>
            <Avatar name={employee.name} size={68} tone="gold" />
            <AppText variant="h2" align="center" style={{ marginTop: 12 }}>
              {employee.name}
            </AppText>
            <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
              {employee.employeeId}
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10 }}>
              <TonePill label={employee.roleLabel} tone="gold" icon="shield-checkmark-outline" />
              <TonePill label={employee.isActive ? 'Active' : 'Deactivated'} tone={employee.isActive ? 'success' : 'danger'} />
              {employee.mustChangePassword ? <TonePill label="Password change pending" tone="warning" /> : null}
            </View>
          </Card>

          {employee.mustChangePassword ? (
            <Notice
              tone="warning"
              icon="alert-circle-outline"
              title="Choose a personal password"
              message="You are still using a temporary password. Change it now to keep your account secure."
              style={{ marginBottom: spacing.lg }}
            />
          ) : null}

          {/* Details */}
          <SectionTitle eyebrow="Staff record" title="Employee details" />
          <Card style={{ marginBottom: spacing.lg }}>
            <InfoRow icon="id-card-outline" label="Employee ID" value={employee.employeeId} mono />
            <InfoRow icon="briefcase-outline" label="Role" value={employee.roleLabel} />
            <InfoRow icon="mail-outline" label="Email" value={employee.email || 'Not added'} valueColor={employee.email ? undefined : colors.muted} />
            <InfoRow icon="call-outline" label="Phone" value={employee.phone || 'Not added'} valueColor={employee.phone ? undefined : colors.muted} />
            <InfoRow
              icon="time-outline"
              label="Last sign-in"
              value={employee.lastLoginAt ? formatDateTime(employee.lastLoginAt) : 'This is your first session'}
            />
            <InfoRow icon="calendar-outline" label="Joined" value={formatDateTime(employee.createdAt)} />
          </Card>

          {/* Security */}
          <SectionTitle eyebrow="Security" title="Session & password" />
          <Card style={{ marginBottom: spacing.lg }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: colors.infoBg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 12
                }}
              >
                <Ionicons name="lock-closed-outline" size={18} color={colors.info} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="bodySemi">Session expiry</AppText>
                <AppText variant="small" color={colors.muted}>
                  {expiresAt ? `This session is valid until ${formatDateTime(expiresAt)} IST.` : 'Sessions expire automatically after a period of inactivity.'}
                </AppText>
              </View>
            </View>
            <AppText variant="small" color={colors.muted} style={{ marginBottom: 14 }}>
              Changing your password signs out every other device. If you forget it, request a reset from the sign-in screen and an
              administrator will issue a one-time code.
            </AppText>
            <Button
              label="Change password"
              onPress={() => nav.navigate('ChangePassword')}
              variant="primary"
              icon="shield-checkmark-outline"
            />
          </Card>

          <Button
            label="Sign out"
            onPress={confirmSignOut}
            variant="ghost"
            icon="log-out-outline"
            style={{ marginBottom: 8 }}
          />
          <AppText variant="tiny" color={colors.mutedLight} align="center">
            Employee accounts are managed by the Owner or HR Manager. Contact them to update your role, email or phone number.
          </AppText>
        </Body>
      </ScrollView>
    </View>
  );
}
