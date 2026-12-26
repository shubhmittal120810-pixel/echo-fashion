import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  Notice,
  PageHeader,
  SelectField,
  TextField,
  colors,
  radii,
  spacing
} from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useResource } from '../../hooks/useResource';
import { adminApi, errorMessage, tasksApi } from '../../api/api';
import type { AppStackParamList } from '../../navigation/types';
import type { Priority } from '../../types';
import { addDaysKey, formatDateKey, isValidDateKey, istDateStr } from '../../utils/format';

type Props = NativeStackScreenProps<AppStackParamList, 'TaskCreate'>;

const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low', sublabel: 'Whenever there is time' },
  { value: 'medium', label: 'Medium', sublabel: 'Normal day-to-day priority' },
  { value: 'high', label: 'High', sublabel: 'Needs attention soon' },
  { value: 'urgent', label: 'Urgent', sublabel: 'Drop everything — today' }
];

export function TaskCreateScreen({ navigation }: Props) {
  const { employee } = useAuth();
  const today = istDateStr();
  const employeesRes = useResource(() => adminApi.employees({ status: 'active' }), []);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<string>('medium');
  const [dueDate, setDueDate] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const assigneeOptions = useMemo(() => {
    const list = (employeesRes.data?.employees || []).filter((e) => e.isActive);
    return list.map((e) => ({
      value: e.id,
      label: e.id === employee?.id ? `${e.name} (You)` : e.name,
      sublabel: `${e.employeeId} · ${e.roleLabel}`
    }));
  }, [employeesRes.data, employee?.id]);

  const quickDates: { label: string; value: string }[] = [
    { label: 'Today', value: today },
    { label: 'Tomorrow', value: addDaysKey(today, 1) },
    { label: 'In 3 days', value: addDaysKey(today, 3) },
    { label: 'In a week', value: addDaysKey(today, 7) },
    { label: 'No due date', value: '' }
  ];

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (title.trim().length < 2) return setError('Enter a clear task title (at least 2 characters).');
    if (!assignedTo) return setError('Choose who should do this task.');
    const due = dueDate.trim();
    if (due) {
      if (!isValidDateKey(due)) return setError('Enter the due date as YYYY-MM-DD (for example ' + today + ').');
      if (due < today) return setError('Due date cannot be in the past.');
    }
    setBusy(true);
    try {
      const result = await tasksApi.create({
        title: title.trim(),
        description: description.trim() || undefined,
        priority: priority as Priority,
        dueDate: due || undefined,
        assignedTo
      });
      const who = result.task.assignedTo.name;
      Alert.alert(
        'Task assigned',
        `${who} has been notified.${due ? ` Due ${formatDateKey(due)}.` : ''}`,
        [{ text: 'Done', onPress: () => navigation.goBack() }]
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      <PageHeader
        eyebrow="Team management"
        title="Assign a task"
        subtitle="Give a teammate clear ownership, priority and a deadline."
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {error ? <Notice tone="danger" icon="alert-circle-outline" message={error} style={{ marginBottom: spacing.lg }} /> : null}

        <Card style={{ marginBottom: spacing.lg }}>
          <TextField
            label="Task title"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Pack and hand over today's Instagram orders"
            maxLength={120}
            autoCapitalize="sentences"
          />
          <TextField
            label="Description (optional)"
            value={description}
            onChangeText={setDescription}
            placeholder="Add context, steps, quantities or links to check…"
            multiline
            maxLength={2000}
            hint="Up to 2000 characters."
            containerStyle={{ marginBottom: 0 }}
          />
        </Card>

        <Card style={{ marginBottom: spacing.lg }}>
          <SelectField
            label="Assign to"
            value={assignedTo || null}
            options={assigneeOptions}
            onChange={setAssignedTo}
            placeholder={employeesRes.loading ? 'Loading team…' : 'Choose a teammate'}
            sheetTitle="Assign to"
            disabled={employeesRes.loading && !employeesRes.data}
            emptyText="No active employees found."
          />
          {employeesRes.error && !employeesRes.data ? (
            <View style={{ marginBottom: spacing.md }}>
              <ErrorBanner message={employeesRes.error} onRetry={employeesRes.reload} />
            </View>
          ) : null}

          <SelectField
            label="Priority"
            value={priority}
            options={PRIORITY_OPTIONS}
            onChange={setPriority}
            sheetTitle="Priority"
          />

          <TextField
            label="Due date (optional)"
            value={dueDate}
            onChangeText={(v) => setDueDate(v.replace(/[^0-9-]/g, '').slice(0, 10))}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            hint={dueDate && isValidDateKey(dueDate) ? `Due ${formatDateKey(dueDate)}` : 'Leave empty if there is no hard deadline.'}
            containerStyle={{ marginBottom: spacing.sm }}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {quickDates.map((q) => {
              const active = dueDate === q.value;
              return (
                <Pressable
                  key={q.label}
                  onPress={() => setDueDate(q.value)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: radii.pill,
                    backgroundColor: active ? colors.ink : colors.paperTint,
                    borderWidth: 1,
                    borderColor: active ? colors.ink : colors.line
                  }}
                >
                  <AppText variant="tiny" color={active ? colors.onDark : colors.textSoft} style={{ fontFamily: 'Manrope_600SemiBold' }}>
                    {q.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Button label="Assign task" onPress={submit} loading={busy} icon="paper-plane-outline" size="lg" />
        <AppText variant="tiny" color={colors.muted} align="center" style={{ marginTop: 12 }}>
          The assignee gets an in-app notification straight away. They can start and complete the task from their app.
        </AppText>
      </ScrollView>
    </View>
  );
}
