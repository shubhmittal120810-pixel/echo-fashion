import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { createNativeStackNavigator, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../auth/AuthContext';
import { AppText, colors, fonts, type IoniconName } from '../components/ui';
import type { AppStackParamList, AuthStackParamList, MainTabParamList } from './types';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';
import { ChangePasswordScreen } from '../screens/auth/ChangePasswordScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { MoreScreen } from '../screens/MoreScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { DownloadAppScreen } from '../screens/DownloadAppScreen';
import { NotificationsScreen } from '../screens/NotificationsScreen';
import { AnnouncementsScreen } from '../screens/AnnouncementsScreen';
import { AnnouncementCreateScreen } from '../screens/AnnouncementCreateScreen';
import { AttendanceScreen, LeaveRequestScreen } from '../screens/attendance/AttendanceScreen';
import { LeaveApprovalsScreen } from '../screens/attendance/LeaveApprovalsScreen';
import { AttendanceTeamScreen } from '../screens/attendance/AttendanceTeamScreen';
import { TasksScreen } from '../screens/tasks/TasksScreen';
import { TaskDetailScreen } from '../screens/tasks/TaskDetailScreen';
import { TaskCreateScreen } from '../screens/tasks/TaskCreateScreen';
import { InventoryScreen, InventoryHubScreen } from '../screens/inventory/InventoryScreen';
import { ProductDetailScreen } from '../screens/inventory/ProductDetailScreen';
import { ProductFormScreen } from '../screens/inventory/ProductFormScreen';
import { InventoryRequestsScreen } from '../screens/inventory/InventoryRequestsScreen';
import { OrdersScreen } from '../screens/orders/OrdersScreen';
import { OrderDetailScreen } from '../screens/orders/OrderDetailScreen';
import { OrderCreateScreen } from '../screens/orders/OrderCreateScreen';
import { AdminOverviewScreen } from '../screens/admin/AdminOverviewScreen';
import { EmployeesScreen } from '../screens/admin/EmployeesScreen';
import { PasswordResetsScreen } from '../screens/admin/PasswordResetsScreen';
import { ActivityScreen } from '../screens/admin/ActivityScreen';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

function tabIcon(active: IoniconName, inactive: IoniconName) {
  return function TabBarIcon({ focused, color, size }: { focused: boolean; color: string; size: number }) {
    return <Ionicons name={focused ? active : inactive} size={size} color={color} />;
  };
}

function MainTabs() {
  const { hasPerm } = useAuth();
  // Orders-centric roles see Orders; inventory-only roles see Inventory; roles
  // with neither permission get a four-tab layout (Home, Attendance, Tasks, More).
  const showOrders = hasPerm('orders.view');
  const showInventory = !showOrders && hasPerm('inventory.view');

  return (
    <Tab.Navigator
      initialRouteName="Home"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.gold,
        tabBarInactiveTintColor: '#8F897E',
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabLabel,
        tabBarHideOnKeyboard: true,
        sceneStyle: { backgroundColor: colors.ivory }
      }}
    >
      <Tab.Screen name="Home" component={DashboardScreen} options={{ title: 'Home', tabBarIcon: tabIcon('home', 'home-outline') }} />
      <Tab.Screen name="Attendance" component={AttendanceScreen} options={{ title: 'Attendance', tabBarIcon: tabIcon('time', 'time-outline') }} />
      {showOrders ? (
        <Tab.Screen name="Orders" component={OrdersScreen} options={{ title: 'Orders', tabBarIcon: tabIcon('receipt', 'receipt-outline') }} />
      ) : showInventory ? (
        <Tab.Screen name="Inventory" component={InventoryScreen} options={{ title: 'Inventory', tabBarIcon: tabIcon('cube', 'cube-outline') }} />
      ) : null}
      <Tab.Screen name="Tasks" component={TasksScreen} options={{ title: 'Tasks', tabBarIcon: tabIcon('checkbox', 'checkbox-outline') }} />
      <Tab.Screen name="More" component={MoreScreen} options={{ title: 'More', tabBarIcon: tabIcon('grid', 'grid-outline') }} />
    </Tab.Navigator>
  );
}

function ChangePasswordRoute() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  return <ChangePasswordScreen forced={false} onDone={() => navigation.goBack()} onCancel={() => navigation.goBack()} />;
}

function AuthNavigator() {
  return (
    <AuthStack.Navigator
      initialRouteName="Login"
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ink }, animation: 'slide_from_right' }}
    >
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <AuthStack.Screen name="ResetPassword" component={ResetPasswordScreen} />
    </AuthStack.Navigator>
  );
}

function AppNavigator() {
  return (
    <AppStack.Navigator
      initialRouteName="Tabs"
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ivory }, animation: 'slide_from_right' }}
    >
      <AppStack.Screen name="Tabs" component={MainTabs} options={{ animation: 'fade' }} />
      <AppStack.Screen name="ChangePassword" component={ChangePasswordRoute} />
      <AppStack.Screen name="Notifications" component={NotificationsScreen} />
      <AppStack.Screen name="Announcements" component={AnnouncementsScreen} />
      <AppStack.Screen name="AnnouncementCreate" component={AnnouncementCreateScreen} options={{ animation: 'slide_from_bottom' }} />
      <AppStack.Screen name="Profile" component={ProfileScreen} />
      <AppStack.Screen name="DownloadApp" component={DownloadAppScreen} />
      <AppStack.Screen name="LeaveRequest" component={LeaveRequestScreen} options={{ animation: 'slide_from_bottom' }} />
      <AppStack.Screen name="LeaveApprovals" component={LeaveApprovalsScreen} />
      <AppStack.Screen name="AttendanceTeam" component={AttendanceTeamScreen} />
      <AppStack.Screen name="TaskDetail" component={TaskDetailScreen} />
      <AppStack.Screen name="TaskCreate" component={TaskCreateScreen} options={{ animation: 'slide_from_bottom' }} />
      <AppStack.Screen name="ProductDetail" component={ProductDetailScreen} />
      <AppStack.Screen name="ProductForm" component={ProductFormScreen} options={{ animation: 'slide_from_bottom' }} />
      <AppStack.Screen name="InventoryRequests" component={InventoryRequestsScreen} />
      <AppStack.Screen name="InventoryHub" component={InventoryHubScreen} />
      <AppStack.Screen name="OrderDetail" component={OrderDetailScreen} />
      <AppStack.Screen name="OrderCreate" component={OrderCreateScreen} options={{ animation: 'slide_from_bottom' }} />
      <AppStack.Screen name="AdminOverview" component={AdminOverviewScreen} />
      <AppStack.Screen name="Employees" component={EmployeesScreen} />
      <AppStack.Screen name="PasswordResets" component={PasswordResetsScreen} />
      <AppStack.Screen name="Activity" component={ActivityScreen} />
    </AppStack.Navigator>
  );
}

function BootScreen() {
  return (
    <View style={styles.boot}>
      <AppText style={styles.bootLogo}>ÉCHO</AppText>
      <AppText variant="caption" color={colors.gold} style={{ marginTop: 6 }}>
        Employee
      </AppText>
      <ActivityIndicator size="small" color={colors.gold} style={{ marginTop: 26 }} />
      <AppText variant="small" color={colors.onDarkMuted} style={{ marginTop: 12 }}>
        Restoring your session…
      </AppText>
    </View>
  );
}

export function RootNavigator() {
  const { booting, token, employee, refreshMe } = useAuth();

  if (booting) return <BootScreen />;
  if (!token || !employee) return <AuthNavigator />;
  if (employee.mustChangePassword) {
    return <ChangePasswordScreen forced onDone={() => void refreshMe()} />;
  }
  return <AppNavigator />;
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.ink,
    borderTopColor: 'rgba(244, 239, 230, 0.12)',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 5
  },
  tabLabel: {
    fontFamily: fonts.sansSemi,
    fontSize: 10.5,
    letterSpacing: 0.2
  },
  boot: {
    flex: 1,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bootLogo: {
    fontFamily: fonts.serifBold,
    fontSize: 42,
    lineHeight: 48,
    letterSpacing: 8,
    color: colors.onDark
  }
});
