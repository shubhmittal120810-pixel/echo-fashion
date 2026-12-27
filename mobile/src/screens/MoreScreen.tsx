import React from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import {
  AppText,
  Avatar,
  Card,
  TonePill,
  colors,
  fonts,
  radii,
  spacing,
  type IoniconName
} from '../components/ui';
import { useAuth } from '../auth/AuthContext';
import { useAppNav } from '../navigation/useAppNav';
import { TONE_STYLES, type Tone } from '../utils/status';

interface MenuItem {
  icon: IoniconName;
  label: string;
  sub?: string;
  tone?: Tone;
  badge?: number;
  onPress: () => void;
}

export function MoreScreen() {
  const nav = useAppNav();
  const insets = useSafeAreaInsets();
  const { employee, logout, hasPerm, unreadCount } = useAuth();

  if (!employee) return null;

  const version = Constants.expoConfig?.version || '1.1.0';

  const confirmSignOut = () => {
    Alert.alert('Sign out?', 'You will need your Employee ID and password to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void logout() }
    ]);
  };

  const account: MenuItem[] = [
    { icon: 'person-circle-outline', label: 'Profile & security', sub: 'Details, session and password', tone: 'gold', onPress: () => nav.navigate('Profile') },
    {
      icon: 'notifications-outline',
      label: 'Notifications',
      sub: unreadCount > 0 ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}` : 'You are all caught up',
      tone: 'info',
      badge: unreadCount,
      onPress: () => nav.navigate('Notifications')
    }
  ];
  if (hasPerm('app.download')) {
    account.push({
      icon: 'download-outline',
      label: 'Download the app',
      sub: 'APK, QR code and install steps',
      tone: 'purple',
      onPress: () => nav.navigate('DownloadApp')
    });
  }

  const work: MenuItem[] = [
    { icon: 'megaphone-outline', label: 'Announcements', sub: 'Company updates and notices', tone: 'danger', onPress: () => nav.navigate('Announcements') },
    { icon: 'leaf-outline', label: 'Apply for leave', sub: 'Request casual, sick or earned leave', tone: 'success', onPress: () => nav.navigate('LeaveRequest') },
    { icon: 'calendar-outline', label: 'My attendance & leave history', sub: 'Open the attendance tab', tone: 'info', onPress: () => nav.navigate('Tabs', { screen: 'Attendance' }) }
  ];
  if (hasPerm('attendance.view_all')) {
    work.push({ icon: 'people-outline', label: 'Team attendance', sub: 'Daily roster and monthly records', tone: 'info', onPress: () => nav.navigate('AttendanceTeam') });
  }
  if (hasPerm('leave.approve')) {
    work.push({ icon: 'checkmark-done-outline', label: 'Leave approvals', sub: 'Review pending requests', tone: 'warning', onPress: () => nav.navigate('LeaveApprovals') });
  }
  if (hasPerm('inventory.view')) {
    if (hasPerm('orders.view')) {
      work.push({ icon: 'cube-outline', label: 'Inventory', sub: 'Products, stock, damage reports', tone: 'gold', onPress: () => nav.navigate('InventoryHub') });
    }
    work.push({
      icon: 'file-tray-full-outline',
      label: hasPerm('inventory.approve')
        ? 'Stock & damage approvals'
        : hasPerm('inventory.update')
          ? 'My inventory requests'
          : 'Stock & damage requests',
      sub: hasPerm('inventory.approve')
        ? 'Approve or reject team requests'
        : hasPerm('inventory.update')
          ? 'Track requests you submitted'
          : 'View stock updates and damage reports',
      tone: 'gold',
      onPress: () => nav.navigate('InventoryRequests')
    });
  }
  if (hasPerm('orders.create')) {
    work.push({ icon: 'add-circle-outline', label: 'Create order', sub: 'Take a new customer order', tone: 'purple', onPress: () => nav.navigate('OrderCreate') });
  }
  if (hasPerm('tasks.assign')) {
    work.push({ icon: 'clipboard-outline', label: 'Assign a task', sub: 'Give work to a team member', tone: 'warning', onPress: () => nav.navigate('TaskCreate') });
  }

  const admin: MenuItem[] = [];
  if (hasPerm('stats.view')) {
    admin.push({ icon: 'stats-chart-outline', label: 'Admin overview', sub: 'Company-wide work summary', tone: 'warning', onPress: () => nav.navigate('AdminOverview') });
  }
  if (hasPerm('employees.view')) {
    admin.push({ icon: 'people-circle-outline', label: 'Employees', sub: 'Team directory and roles', tone: 'info', onPress: () => nav.navigate('Employees') });
  }
  if (hasPerm('employees.manage')) {
    admin.push({ icon: 'key-outline', label: 'Password reset requests', sub: 'Issue one-time reset codes', tone: 'gold', onPress: () => nav.navigate('PasswordResets') });
  }
  if (hasPerm('activity.view')) {
    admin.push({ icon: 'pulse-outline', label: 'Activity log', sub: 'Recent actions across ÉCHO', tone: 'purple', onPress: () => nav.navigate('Activity') });
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.ink }}
      contentContainerStyle={{ flexGrow: 1, backgroundColor: colors.ink }}
      showsVerticalScrollIndicator={false}
    >
      {/* Dark header */}
      <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 34 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
          <AppText style={{ fontFamily: fonts.serif, fontSize: 26, letterSpacing: 4, color: colors.onDark }}>ÉCHO</AppText>
          <AppText variant="caption" color={colors.gold} style={{ marginLeft: 10 }}>
            Workspace
          </AppText>
        </View>

        <Pressable
          onPress={() => nav.navigate('Profile')}
          accessibilityRole="button"
          accessibilityLabel="Open profile"
          style={({ pressed }) => [
            {
              flexDirection: 'row',
              alignItems: 'center',
              marginTop: 22,
              padding: 16,
              borderRadius: radii.lg,
              backgroundColor: 'rgba(244, 239, 230, 0.05)',
              borderWidth: 1,
              borderColor: 'rgba(244, 239, 230, 0.12)',
              opacity: pressed ? 0.85 : 1
            }
          ]}
        >
          <Avatar name={employee.name} size={54} tone="gold" />
          <View style={{ flex: 1, marginLeft: 14, paddingRight: 8 }}>
            <AppText style={{ fontFamily: fonts.serif, fontSize: 21, lineHeight: 26, color: colors.onDark }} numberOfLines={1}>
              {employee.name}
            </AppText>
            <AppText variant="small" color={colors.onDarkMuted} style={{ marginTop: 3 }} numberOfLines={1}>
              {employee.roleLabel} · {employee.employeeId}
            </AppText>
            <View style={{ marginTop: 8 }}>
              {employee.mustChangePassword ? (
                <TonePill label="Password change pending" tone="warning" icon="alert-circle-outline" />
              ) : (
                <TonePill label={employee.isActive ? 'Active staff account' : 'Deactivated'} tone={employee.isActive ? 'success' : 'danger'} />
              )}
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.onDarkMuted} />
        </Pressable>
      </View>

      {/* Ivory body */}
      <View
        style={{
          flexGrow: 1,
          backgroundColor: colors.ivory,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          marginTop: -20,
          paddingTop: 22,
          paddingHorizontal: 18,
          paddingBottom: 36
        }}
      >
        <MenuSection title="Account" eyebrow="You" items={account} />
        <MenuSection title="Work" eyebrow="Day to day" items={work} />
        {admin.length > 0 ? <MenuSection title="Administration" eyebrow="Oversight" items={admin} /> : null}

        <Card style={{ marginTop: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: colors.dangerBg,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 12
              }}
            >
              <Ionicons name="log-out-outline" size={18} color={colors.danger} />
            </View>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <AppText variant="bodySemi">Sign out</AppText>
              <AppText variant="small" color={colors.muted}>
                End this session on this device.
              </AppText>
            </View>
            <Pressable
              onPress={confirmSignOut}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              style={({ pressed }) => [
                {
                  paddingHorizontal: 16,
                  height: 38,
                  borderRadius: radii.pill,
                  backgroundColor: colors.ink,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.8 : 1
                }
              ]}
            >
              <AppText variant="button" color={colors.onDark} style={{ fontSize: 12.5 }}>
                Sign out
              </AppText>
            </Pressable>
          </View>
        </Card>

        <View style={{ alignItems: 'center', marginTop: 26 }}>
          <AppText style={{ fontFamily: fonts.serif, fontSize: 20, letterSpacing: 4, color: colors.goldDeep }}>ÉCHO</AppText>
          <AppText variant="tiny" color={colors.muted} style={{ marginTop: 4 }}>
            Employee App · Version {version}
          </AppText>
          <AppText variant="tiny" color={colors.mutedLight} style={{ marginTop: 2 }}>
            Staff access only. Contact your Owner, Manager or HR for account help.
          </AppText>
        </View>
      </View>
    </ScrollView>
  );
}

function MenuSection({ eyebrow, title, items }: { eyebrow: string; title: string; items: MenuItem[] }) {
  if (!items.length) return null;
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <AppText variant="caption" color={colors.goldDeep} style={{ marginBottom: 3 }}>
        {eyebrow}
      </AppText>
      <AppText variant="h3" style={{ marginBottom: 10 }}>
        {title}
      </AppText>
      <Card padded={false}>
        {items.map((item, index) => {
          const palette = TONE_STYLES[item.tone || 'gold'];
          return (
            <Pressable
              key={item.label}
              onPress={item.onPress}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={({ pressed }) => [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 14,
                  paddingVertical: 13,
                  borderTopWidth: index === 0 ? 0 : 1,
                  borderTopColor: colors.line
                },
                pressed ? { backgroundColor: colors.paperTint } : null
              ]}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: palette.bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 12
                }}
              >
                <Ionicons name={item.icon} size={18} color={palette.fg} />
              </View>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <AppText variant="bodySemi" numberOfLines={1}>
                  {item.label}
                </AppText>
                {item.sub ? (
                  <AppText variant="small" color={colors.muted} numberOfLines={1} style={{ marginTop: 1 }}>
                    {item.sub}
                  </AppText>
                ) : null}
              </View>
              {item.badge && item.badge > 0 ? (
                <View
                  style={{
                    minWidth: 22,
                    height: 22,
                    paddingHorizontal: 6,
                    borderRadius: 11,
                    backgroundColor: colors.gold,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginRight: 8
                  }}
                >
                  <AppText variant="tiny" color={colors.ink} style={{ fontFamily: fonts.sansBold, fontSize: 10.5 }}>
                    {item.badge > 99 ? '99+' : item.badge}
                  </AppText>
                </View>
              ) : null}
              <Ionicons name="chevron-forward" size={16} color={colors.mutedLight} />
            </Pressable>
          );
        })}
      </Card>
    </View>
  );
}
