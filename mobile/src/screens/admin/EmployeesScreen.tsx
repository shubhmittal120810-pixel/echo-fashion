import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppText,
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingView,
  Notice,
  PageHeader,
  Segmented,
  SelectField,
  Sheet,
  TextField,
  TonePill,
  colors,
  fonts,
  radii,
  spacing,
  type SelectOption
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAppNav } from '../../navigation/useAppNav';
import { useResource } from '../../hooks/useResource';
import {
  adminApi,
  errorMessage,
  type EmployeeCreatePayload,
  type EmployeeUpdatePayload
} from '../../api/api';
import type { Employee, Role } from '../../types';
import { formatDateTime, formatRelative } from '../../utils/format';

type RoleFilter = 'all' | Role;
type StatusFilter = 'all' | 'active' | 'inactive';

const EMPLOYEE_ID_RE = /^[A-Za-z0-9._-]{3,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9][0-9\s-]{6,18}$/;

function validateEmail(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  return EMAIL_RE.test(v) ? null : 'Enter a valid email address.';
}

function validatePhone(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const digits = v.replace(/\D/g, '').length;
  return PHONE_RE.test(v) && digits >= 7 && digits <= 15 ? null : 'Enter a valid phone number (7–15 digits).';
}

interface CreateForm {
  employeeId: string;
  name: string;
  role: Role;
  email: string;
  phone: string;
  password: string;
}

const EMPTY_CREATE: CreateForm = { employeeId: '', name: '', role: 'sales', email: '', phone: '', password: '' };

interface EditForm {
  name: string;
  email: string;
  phone: string;
  role: Role;
  isActive: boolean;
}

interface Credentials {
  kind: 'created' | 'reset';
  name: string;
  employeeId: string;
  password: string;
}

export function EmployeesScreen() {
  const nav = useAppNav();
  const { employee: me, hasPerm } = useAuth();
  const canManage = hasPerm('employees.manage');
  const canAssignOwner = me?.role === 'owner';

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const res = useResource(
    () =>
      adminApi.employees({
        search: debounced || undefined,
        role: roleFilter !== 'all' ? roleFilter : undefined,
        status: statusFilter
      }),
    [debounced, roleFilter, statusFilter]
  );
  const catalogRes = useResource(() => adminApi.roleCatalog(), []);

  const employees = res.data?.employees || [];
  const summary = res.data?.summary;
  const catalog = catalogRes.data?.roles || [];
  const filtered = debounced !== search.trim() || res.loading;

  // Roles offered when assigning a role. Non-Owner administrators (HR Manager)
  // cannot create or promote Owner accounts.
  const assignRoleOptions = useMemo<SelectOption[]>(
    () =>
      catalog
        .filter((r) => r.key !== 'owner' || canAssignOwner)
        .map((r) => ({ value: r.key, label: r.label, sublabel: `${r.rankLabel} · ${r.groupLabel} · ${r.description}` })),
    [catalog, canAssignOwner]
  );

  const filterRoleOptions = useMemo<SelectOption[]>(
    () => [
      {
        value: 'all',
        label: 'All roles',
        sublabel: `Show every role · ${summary?.total ?? 0} employee${(summary?.total ?? 0) === 1 ? '' : 's'}`
      },
      ...catalog.map((r) => {
        const count = summary?.byRole[r.key] ?? 0;
        return {
          value: r.key,
          label: r.label,
          sublabel: `${r.rankLabel} · ${r.groupLabel} · ${count} employee${count === 1 ? '' : 's'}`
        };
      })
    ],
    [catalog, summary]
  );

  /* ------------------------------ create ------------------------------ */
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>(EMPTY_CREATE);
  const [createErrors, setCreateErrors] = useState<Partial<Record<keyof CreateForm, string>>>({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const openCreate = () => {
    setCreateForm(EMPTY_CREATE);
    setCreateErrors({});
    setCreateError(null);
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    if (creating) return;
    setCreateError(null);
    const errors: Partial<Record<keyof CreateForm, string>> = {};
    const employeeId = createForm.employeeId.trim().toUpperCase();
    const name = createForm.name.trim();
    const email = createForm.email.trim();
    const phone = createForm.phone.trim();
    if (!employeeId) errors.employeeId = 'Employee ID is required.';
    else if (!EMPLOYEE_ID_RE.test(employeeId)) errors.employeeId = 'Use 3–20 letters, numbers, dots, dashes or underscores.';
    if (name.length < 2) errors.name = 'Enter the employee’s full name (at least 2 characters).';
    if (!catalog.some((r) => r.key === createForm.role)) errors.role = 'Choose a role.';
    const emailError = validateEmail(email);
    if (emailError) errors.email = emailError;
    const phoneError = validatePhone(phone);
    if (phoneError) errors.phone = phoneError;
    if (createForm.password) {
      if (createForm.password.length < 8 || createForm.password.length > 128) {
        errors.password = 'Use 8–128 characters.';
      } else if (!/[A-Za-z]/.test(createForm.password) || !/[0-9]/.test(createForm.password)) {
        errors.password = 'Include at least one letter and one number.';
      }
    }
    setCreateErrors(errors);
    if (Object.keys(errors).length) return;

    const payload: EmployeeCreatePayload = { employeeId, name, role: createForm.role };
    if (email) payload.email = email;
    if (phone) payload.phone = phone;
    if (createForm.password) payload.password = createForm.password;

    setCreating(true);
    try {
      const result = await adminApi.createEmployee(payload);
      setCreateOpen(false);
      if (result.temporaryPassword) {
        setCredentials({
          kind: 'created',
          name: result.employee.name,
          employeeId: result.employee.employeeId,
          password: result.temporaryPassword
        });
      } else {
        Alert.alert('Employee added', `${result.employee.name} (${result.employee.employeeId}) can now sign in with the password you set.`);
      }
      await res.reload();
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  /* ------------------------------- edit ------------------------------- */
  const [editing, setEditing] = useState<Employee | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ name: '', email: '', phone: '', role: 'sales', isActive: true });
  const [editErrors, setEditErrors] = useState<Partial<Record<'name' | 'email' | 'phone' | 'role', string>>>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setEditForm({
      name: emp.name,
      email: emp.email || '',
      phone: emp.phone || '',
      role: emp.role,
      isActive: emp.isActive
    });
    setEditErrors({});
    setEditError(null);
  };

  const isSelf = Boolean(editing && me && editing.id === me.id);
  const ownerTarget = editing?.role === 'owner';
  const canEditTarget = canManage && (!ownerTarget || canAssignOwner);

  const submitEdit = async () => {
    if (!editing || saving || resetting || !canEditTarget) return;
    setEditError(null);
    const errors: Partial<Record<'name' | 'email' | 'phone' | 'role', string>> = {};
    const name = editForm.name.trim();
    const email = editForm.email.trim();
    const phone = editForm.phone.trim();
    if (name.length < 2) errors.name = 'Enter the employee’s full name (at least 2 characters).';
    const emailError = validateEmail(email);
    if (emailError) errors.email = emailError;
    const phoneError = validatePhone(phone);
    if (phoneError) errors.phone = phoneError;
    setEditErrors(errors);
    if (Object.keys(errors).length) return;

    const payload: EmployeeUpdatePayload = {};
    if (name !== editing.name) payload.name = name;
    const nextEmail = email || null;
    if (nextEmail !== (editing.email || null)) payload.email = nextEmail;
    const nextPhone = phone || null;
    if (nextPhone !== (editing.phone || null)) payload.phone = nextPhone;
    if (!isSelf && editForm.role !== editing.role) payload.role = editForm.role;
    if (!isSelf && editForm.isActive !== editing.isActive) payload.isActive = editForm.isActive;

    if (!Object.keys(payload).length) {
      setEditing(null);
      return;
    }

    setSaving(true);
    try {
      const result = await adminApi.updateEmployee(editing.id, payload);
      setEditing(null);
      if (result.employee.role !== editing.role) {
        Alert.alert('Role updated', `${result.employee.name} is now ${result.employee.roleLabel}. Their existing sessions were signed out so the new access applies.`);
      } else if (editing.isActive && !result.employee.isActive) {
        Alert.alert('Employee deactivated', `${result.employee.name} can no longer sign in. Their active sessions were ended.`);
      }
      await res.reload();
    } catch (err) {
      setEditError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const confirmReset = () => {
    if (!editing || resetting || !canEditTarget) return;
    const target = editing;
    Alert.alert(
      'Issue a temporary password?',
      `${target.name} (${target.employeeId}) will be signed out everywhere and must choose a new password the next time they sign in.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Issue password',
          style: 'destructive',
          onPress: async () => {
            setResetting(true);
            setEditError(null);
            try {
              const result = await adminApi.resetEmployeePassword(target.id);
              setEditing(null);
              setCredentials({
                kind: 'reset',
                name: target.name,
                employeeId: result.employeeId,
                password: result.temporaryPassword
              });
              await res.reload();
            } catch (err) {
              setEditError(errorMessage(err));
            } finally {
              setResetting(false);
            }
          }
        }
      ]
    );
  };

  /* --------------------------- credentials ---------------------------- */
  const [credentials, setCredentials] = useState<Credentials | null>(null);

  return (
    <View style={{ flex: 1, backgroundColor: colors.ink }}>
      <PageHeader
        eyebrow="Team directory"
        title="Employees"
        subtitle={
          summary
            ? `${summary.active} active · ${summary.inactive} inactive · ${summary.total} total`
            : canManage
              ? 'Add staff, assign roles and manage access.'
              : 'View the team and their roles.'
        }
        onBack={() => nav.goBack()}
        right={
          canManage ? (
            <IconButton name="person-add-outline" onPress={openCreate} tone="gold" size={40} iconSize={19} accessibilityLabel="Add employee" />
          ) : undefined
        }
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ivory }}
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 44 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={res.refresh}
            tintColor={colors.goldDeep}
            colors={[colors.goldDeep]}
            progressBackgroundColor={colors.paper}
          />
        }
      >
        {!canManage ? (
          <Notice
            tone="info"
            icon="eye-outline"
            message="You have view-only access to the directory. Only the Owner or HR Manager can add employees, change roles or reset passwords."
            style={{ marginBottom: spacing.md }}
          />
        ) : null}

        <TextField
          placeholder="Search by name, Employee ID or email"
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          containerStyle={{ marginBottom: spacing.sm }}
        />
        {catalogRes.error && !catalogRes.data ? (
          <View style={{ marginBottom: spacing.md }}>
            <ErrorBanner message={`Could not load the role catalogue. ${catalogRes.error}`} onRetry={catalogRes.reload} />
          </View>
        ) : null}
        <SelectField
          value={roleFilter}
          options={filterRoleOptions}
          onChange={(v) => setRoleFilter(v as RoleFilter)}
          placeholder="All roles"
          sheetTitle="Filter by role"
        />
        <Segmented
          options={[
            { label: 'All statuses', value: 'all', count: summary?.total ?? 0 },
            { label: 'Active', value: 'active', count: summary?.active ?? 0 },
            { label: 'Inactive', value: 'inactive', count: summary?.inactive ?? 0 }
          ]}
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as StatusFilter)}
          style={{ marginBottom: spacing.lg }}
        />

        {res.loading && !res.data ? (
          <Card>
            <LoadingView label="Loading employees…" />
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

            {employees.length === 0 ? (
              <Card>
                <EmptyState
                  icon="people-outline"
                  title={search.trim() || roleFilter !== 'all' || statusFilter !== 'all' ? 'No matching employees' : 'No employees yet'}
                  message={
                    search.trim() || roleFilter !== 'all' || statusFilter !== 'all'
                      ? 'Try a different search term or clear the filters.'
                      : canManage
                        ? 'Add your first team member and share their temporary password privately.'
                        : 'Employees added by an administrator will appear here.'
                  }
                  actionLabel={canManage ? 'Add employee' : undefined}
                  onAction={canManage ? openCreate : undefined}
                />
              </Card>
            ) : (
              <Card padded={false} style={filtered ? { opacity: 0.6 } : undefined}>
                {employees.map((emp, index) => {
                  const self = me?.id === emp.id;
                  return (
                    <Pressable
                      key={emp.id}
                      onPress={() => openEdit(emp)}
                      accessibilityRole="button"
                      accessibilityLabel={`${emp.name}, ${emp.roleLabel}`}
                      style={({ pressed }) => [
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          paddingHorizontal: 14,
                          paddingVertical: 13,
                          borderTopWidth: index === 0 ? 0 : 1,
                          borderTopColor: colors.line,
                          opacity: emp.isActive ? 1 : 0.68
                        },
                        pressed ? { backgroundColor: colors.paperTint } : null
                      ]}
                    >
                      <Avatar name={emp.name} size={42} tone={emp.isActive ? 'ink' : 'soft'} />
                      <View style={{ flex: 1, marginLeft: 12, paddingRight: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <AppText variant="bodySemi" numberOfLines={1} style={{ flexShrink: 1 }}>
                            {emp.name}
                          </AppText>
                          {self ? (
                            <View style={{ marginLeft: 6, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: colors.paperTint }}>
                              <AppText variant="tiny" color={colors.textSoft} style={{ fontFamily: fonts.sansBold, fontSize: 9.5 }}>
                                YOU
                              </AppText>
                            </View>
                          ) : null}
                        </View>
                        <AppText variant="small" color={colors.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                          {emp.employeeId} · {emp.roleLabel}
                        </AppText>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                          <TonePill label={emp.isActive ? 'Active' : 'Inactive'} tone={emp.isActive ? 'success' : 'danger'} />
                          {emp.mustChangePassword ? <TonePill label="Temp password" tone="warning" icon="key-outline" /> : null}
                        </View>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.mutedLight} />
                    </Pressable>
                  );
                })}
              </Card>
            )}

            {employees.length > 0 ? (
              <AppText variant="tiny" color={colors.mutedLight} align="center" style={{ marginTop: 14 }}>
                {canManage ? 'Tap an employee to edit their details, role or access.' : 'Tap an employee to view their record.'}
              </AppText>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Add employee sheet */}
      <Sheet
        visible={createOpen}
        title="Add employee"
        subtitle="They will be asked to choose a new password at first sign-in."
        onClose={() => {
          if (!creating) setCreateOpen(false);
        }}
        footer={
          <Button
            label="Add employee"
            onPress={() => void submitCreate()}
            variant="primary"
            icon="person-add-outline"
            loading={creating}
            disabled={creating}
          />
        }
      >
        {createError ? <Notice tone="danger" icon="alert-circle-outline" message={createError} style={{ marginBottom: spacing.md }} /> : null}
        <TextField
          label="Employee ID"
          placeholder="e.g. ECHO-0002"
          value={createForm.employeeId}
          onChangeText={(v) => setCreateForm((f) => ({ ...f, employeeId: v.toUpperCase() }))}
          autoCapitalize="characters"
          autoCorrect={false}
          error={createErrors.employeeId}
          hint="3–20 letters, numbers, dots, dashes or underscores. Used to sign in."
        />
        <TextField
          label="Full name"
          placeholder="Employee’s full name"
          value={createForm.name}
          onChangeText={(v) => setCreateForm((f) => ({ ...f, name: v }))}
          autoCapitalize="words"
          error={createErrors.name}
        />
        <SelectField
          label="Role"
          value={createForm.role}
          options={assignRoleOptions}
          onChange={(v) => setCreateForm((f) => ({ ...f, role: v as Role }))}
          error={createErrors.role}
          sheetTitle="Assign a role"
          hint="Ordered from highest to lowest influence. Higher roles can operate every lower role."
          emptyText={catalogRes.loading ? 'Loading roles…' : 'No roles available.'}
        />
        <TextField
          label="Email (optional)"
          placeholder="name@example.com"
          value={createForm.email}
          onChangeText={(v) => setCreateForm((f) => ({ ...f, email: v }))}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          error={createErrors.email}
        />
        <TextField
          label="Phone (optional)"
          placeholder="+91 98765 43210"
          value={createForm.phone}
          onChangeText={(v) => setCreateForm((f) => ({ ...f, phone: v }))}
          keyboardType="phone-pad"
          error={createErrors.phone}
        />
        <TextField
          label="Initial password (optional)"
          placeholder="Leave blank to generate a temporary password"
          value={createForm.password}
          onChangeText={(v) => setCreateForm((f) => ({ ...f, password: v }))}
          autoCapitalize="none"
          autoCorrect={false}
          error={createErrors.password}
          hint="If blank, ÉCHO generates a strong temporary password and shows it once after saving."
        />
      </Sheet>

      {/* Edit employee sheet */}
      <Sheet
        visible={Boolean(editing)}
        title={editing ? editing.name : 'Employee'}
        subtitle={editing ? `${editing.employeeId} · joined ${formatDateTime(editing.createdAt)}` : undefined}
        onClose={() => {
          if (!saving && !resetting) setEditing(null);
        }}
        footer={
          editing && canEditTarget ? (
            <View style={{ gap: 10 }}>
              <Button
                label="Save changes"
                onPress={() => void submitEdit()}
                variant="primary"
                icon="checkmark-outline"
                loading={saving}
                disabled={saving || resetting}
              />
              {!isSelf ? (
                <Button
                  label="Issue temporary password"
                  onPress={confirmReset}
                  variant="ghost"
                  icon="key-outline"
                  loading={resetting}
                  disabled={saving || resetting}
                />
              ) : null}
            </View>
          ) : undefined
        }
      >
        {editing ? (
          <>
            {editError ? <Notice tone="danger" icon="alert-circle-outline" message={editError} style={{ marginBottom: spacing.md }} /> : null}
            {!canEditTarget ? (
              <Notice
                tone="info"
                icon="eye-outline"
                message={
                  ownerTarget
                    ? 'Owner accounts can only be managed by an Owner. You can view this record.'
                    : 'View only. Contact the Owner or HR Manager to change employee records.'
                }
                style={{ marginBottom: spacing.md }}
              />
            ) : null}
            {isSelf && canEditTarget ? (
              <Notice
                tone="info"
                icon="shield-checkmark-outline"
                message="You cannot change your own role or deactivate your own account. Use Profile → Change password to update your password."
                style={{ marginBottom: spacing.md }}
              />
            ) : null}

            {!canEditTarget ? (
              <>
                <View style={{ marginBottom: spacing.sm }}>
                  <InfoLine label="Full name" value={editing.name} />
                  <InfoLine label="Employee ID" value={editing.employeeId} />
                  <InfoLine label="Role" value={editing.roleLabel} />
                  <InfoLine label="Email" value={editing.email || 'Not added'} />
                  <InfoLine label="Phone" value={editing.phone || 'Not added'} />
                  <InfoLine label="Status" value={editing.isActive ? 'Active' : 'Inactive'} />
                  <InfoLine label="Last sign-in" value={editing.lastLoginAt ? formatDateTime(editing.lastLoginAt) : 'Never'} />
                  <InfoLine label="Password" value={editing.mustChangePassword ? 'Temporary — change required' : 'Personal password set'} />
                </View>
              </>
            ) : (
              <>
                <TextField
                  label="Full name"
                  value={editForm.name}
                  onChangeText={(v) => setEditForm((f) => ({ ...f, name: v }))}
                  autoCapitalize="words"
                  error={editErrors.name}
                  editable={!saving && !resetting}
                />
                <SelectField
                  label="Role"
                  value={editForm.role}
                  options={assignRoleOptions.filter((o) => !isSelf || o.value === editing.role)}
                  onChange={(v) => setEditForm((f) => ({ ...f, role: v as Role }))}
                  error={editErrors.role}
                  disabled={isSelf || saving || resetting}
                  sheetTitle="Assign a role"
                />
                {editForm.role !== editing.role && !isSelf ? (
                  <Notice
                    tone="warning"
                    icon="alert-circle-outline"
                    message="Changing a role signs the employee out everywhere so the new access applies immediately."
                    style={{ marginBottom: spacing.md }}
                  />
                ) : null}
                <TextField
                  label="Email (optional)"
                  placeholder="name@example.com"
                  value={editForm.email}
                  onChangeText={(v) => setEditForm((f) => ({ ...f, email: v }))}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  error={editErrors.email}
                  editable={!saving && !resetting}
                />
                <TextField
                  label="Phone (optional)"
                  placeholder="+91 98765 43210"
                  value={editForm.phone}
                  onChangeText={(v) => setEditForm((f) => ({ ...f, phone: v }))}
                  keyboardType="phone-pad"
                  error={editErrors.phone}
                  editable={!saving && !resetting}
                />
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: colors.paper,
                    borderWidth: 1,
                    borderColor: colors.line,
                    borderRadius: radii.md,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    marginBottom: spacing.md,
                    opacity: isSelf ? 0.55 : 1
                  }}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <AppText variant="bodySemi">Active account</AppText>
                    <AppText variant="small" color={colors.muted} style={{ marginTop: 1 }}>
                      {editForm.isActive
                        ? 'Can sign in and use ÉCHO Employee.'
                        : 'Cannot sign in. Existing sessions are ended immediately.'}
                    </AppText>
                  </View>
                  <Switch
                    value={editForm.isActive}
                    onValueChange={(v) => setEditForm((f) => ({ ...f, isActive: v }))}
                    disabled={isSelf || saving || resetting}
                    trackColor={{ false: colors.lineStrong, true: colors.gold }}
                    thumbColor={editForm.isActive ? colors.ink : colors.paper}
                  />
                </View>
                <View style={{ backgroundColor: colors.paperTint, borderRadius: radii.md, padding: 12, marginBottom: spacing.sm }}>
                  <AppText variant="small" color={colors.textSoft}>
                    <AppText variant="smallSemi">Last sign-in: </AppText>
                    {editing.lastLoginAt ? formatRelative(editing.lastLoginAt) : 'Never signed in'}
                    {'  ·  '}
                    <AppText variant="smallSemi">Password: </AppText>
                    {editing.mustChangePassword ? 'Temporary — change required at next sign-in' : 'Personal password set'}
                  </AppText>
                </View>
              </>
            )}
          </>
        ) : null}
      </Sheet>

      {/* Credentials sheet */}
      <Sheet
        visible={Boolean(credentials)}
        title={credentials?.kind === 'created' ? 'Employee added' : 'Temporary password issued'}
        subtitle={credentials ? `${credentials.name} · ${credentials.employeeId}` : undefined}
        onClose={() => setCredentials(null)}
        footer={<Button label="Done" onPress={() => setCredentials(null)} variant="primary" />}
      >
        {credentials ? (
          <>
            <Notice
              tone="warning"
              icon="eye-outline"
              message="This password is shown only once. Share it privately with the employee — they must choose a new password when they sign in."
              style={{ marginBottom: spacing.md }}
            />
            <View
              style={{
                backgroundColor: colors.ink,
                borderRadius: radii.lg,
                padding: 18,
                marginBottom: spacing.md
              }}
            >
              <AppText variant="caption" color={colors.gold} style={{ marginBottom: 6 }}>
                Employee ID
              </AppText>
              <AppText variant="mono" color={colors.onDark} selectable style={{ fontSize: 16, letterSpacing: 1.4 }}>
                {credentials.employeeId}
              </AppText>
              <View style={{ height: 1, backgroundColor: 'rgba(244, 239, 230, 0.14)', marginVertical: 14 }} />
              <AppText variant="caption" color={colors.gold} style={{ marginBottom: 6 }}>
                Temporary password
              </AppText>
              <AppText
                color={colors.onDark}
                selectable
                style={{ fontFamily: fonts.sansBold, fontSize: 21, lineHeight: 28, letterSpacing: 1.6 }}
              >
                {credentials.password}
              </AppText>
            </View>
            <AppText variant="small" color={colors.muted} style={{ marginBottom: spacing.sm }}>
              Press and hold the password to copy it. On first sign-in the employee is required to set a personal password before
              opening the workspace.
            </AppText>
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line }}>
      <AppText variant="small" color={colors.muted} style={{ width: 112 }}>
        {label}
      </AppText>
      <AppText variant="smallSemi" style={{ flex: 1, textAlign: 'right' }} selectable>
        {value}
      </AppText>
    </View>
  );
}
