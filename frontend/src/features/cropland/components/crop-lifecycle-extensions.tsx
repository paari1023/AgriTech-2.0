'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode } from '@/types/auth';
import type {
  AgronomicTask,
  Crop,
  Harvest,
  HarvestPassport,
  InputType,
  InputUnit,
  PHIStatus,
  TaskStatus,
  TaskType,
} from '@/types/cropland';
import {
  formatStatusBadge,
  GROWTH_STAGE_LABELS,
  INPUT_TYPE_LABELS,
  INPUT_UNIT_OPTIONS,
  TASK_TYPE_LABELS,
} from '../constants';
import {
  createInputApplicationSchema,
  createSoilReadingSchema,
  createTaskSchema,
  updateTaskStatusSchema,
} from '../schemas';
import { getHarvestPassport } from '../services/cropland-api';
import { croplandKeys } from '../api/queries';
import {
  useCreateCropTask,
  useCropInputs,
  useCropTasks,
  useCropTimeline,
  usePlotSoilReadings,
  useRecordCropInput,
  useRecordPlotSoilReading,
  useUpdateTaskStatus,
} from '../api/hooks';

type ExtensionSubTab = 'tasks' | 'soil_inputs' | 'timeline' | 'passport';

const CLEAR_PHI: PHIStatus = {
  clear: true,
  remainingDays: 0,
};

type CropLifecycleExtensionsPanelProps = {
  crop: Crop;
  harvests: Harvest[];
  currentUserId: string;
  activeRole: RoleCode;
  syncToken: string;
  onNotice: (message: string) => void;
  onError: (problem: unknown) => void;
};

export function CropLifecycleExtensionsPanel(props: CropLifecycleExtensionsPanelProps) {
  return (
    <EnsureQueryProvider>
      <CropLifecycleExtensionsContent {...props} />
    </EnsureQueryProvider>
  );
}

function CropLifecycleExtensionsContent({
  crop,
  harvests,
  currentUserId,
  activeRole,
  onNotice,
  onError,
}: CropLifecycleExtensionsPanelProps) {
  const isCropFarmer = activeRole === 'farmer' && crop.farmerId === currentUserId;
  const canRecordSoil =
    isCropFarmer ||
    activeRole === 'landowner' ||
    activeRole === 'agriculture_officer' ||
    activeRole === 'environmental_officer';

  const [subTab, setSubTab] = useState<ExtensionSubTab>('tasks');
  const queryClient = useQueryClient();

  const tasksQuery = useCropTasks(crop.id);
  const soilQuery = usePlotSoilReadings(crop.landId ?? '', Boolean(crop.landId));
  const inputsQuery = useCropInputs(crop.id);
  const timelineQuery = useCropTimeline(crop.id);

  const createTaskMutation = useCreateCropTask();
  const updateTaskMutation = useUpdateTaskStatus();
  const recordSoilMutation = useRecordPlotSoilReading();
  const recordInputMutation = useRecordCropInput();

  const tasks = tasksQuery.data?.tasks ?? [];
  const soilReadings = crop.landId ? (soilQuery.data?.readings ?? []) : [];
  const inputs = inputsQuery.data?.inputs ?? [];
  const phiStatus = inputsQuery.data?.phiStatus ?? CLEAR_PHI;
  const timeline = timelineQuery.data?.timeline ?? null;

  // Task form state
  const [taskType, setTaskType] = useState<TaskType>('custom');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [taskDescription, setTaskDescription] = useState('');
  const [taskFormError, setTaskFormError] = useState('');
  const taskBusy = createTaskMutation.isPending || updateTaskMutation.isPending;

  // Soil form state
  const [phLevel, setPhLevel] = useState('6.4');
  const [moisturePct, setMoisturePct] = useState('45');
  const [npkNotes, setNpkNotes] = useState('');
  const [soilError, setSoilError] = useState('');
  const soilBusy = recordSoilMutation.isPending;

  // Input application form state
  const [inputType, setInputType] = useState<InputType>('fertilizer');
  const [productName, setProductName] = useState('');
  const [quantity, setQuantity] = useState('25');
  const [unit, setUnit] = useState<InputUnit>('kg');
  const [appliedDate, setAppliedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [phiDays, setPhiDays] = useState('0');
  const [inputNotes, setInputNotes] = useState('');
  const [inputError, setInputError] = useState('');
  const inputBusy = recordInputMutation.isPending;

  // Passport preview state (scoped to the active crop so switching crops clears stale passports)
  const [passport, setPassport] = useState<HarvestPassport | null>(null);
  const [passportLoadingId, setPassportLoadingId] = useState<string | null>(null);
  const activePassport = passport && passport.crop.cropId === crop.id ? passport : null;

  async function handleCreateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTaskFormError('');
    const parsed = createTaskSchema.safeParse({
      taskType,
      title: taskTitle,
      description: taskDescription,
      dueDate: taskDueDate,
    });
    if (!parsed.success) {
      setTaskFormError(parsed.error.issues[0]?.message ?? 'Check task fields.');
      return;
    }
    try {
      await createTaskMutation.mutateAsync({ cropId: crop.id, payload: parsed.data });
      setTaskTitle('');
      setTaskDescription('');
      onNotice('Seasonal cultivation task added to crop schedule.');
    } catch (problem) {
      onError(problem);
    }
  }

  async function handleTransitionTask(task: AgronomicTask, status: TaskStatus) {
    const parsed = updateTaskStatusSchema.safeParse({ status });
    if (!parsed.success) return;
    try {
      await updateTaskMutation.mutateAsync({ taskId: task.id, payload: parsed.data });
      onNotice(`Task "${task.title}" marked ${status}.`);
    } catch (problem) {
      onError(problem);
    }
  }

  async function handleRecordSoil(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!crop.landId) return;
    setSoilError('');
    const parsed = createSoilReadingSchema.safeParse({
      phLevel: Number(phLevel),
      moisturePct: Number(moisturePct),
      npkNotes,
      recordedAt: '',
    });
    if (!parsed.success) {
      setSoilError(parsed.error.issues[0]?.message ?? 'Check soil reading values.');
      return;
    }
    try {
      await recordSoilMutation.mutateAsync({ plotId: crop.landId, payload: parsed.data });
      setNpkNotes('');
      onNotice('Plot soil pH and moisture reading recorded.');
    } catch (problem) {
      onError(problem);
    }
  }

  async function handleRecordInput(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInputError('');
    const parsed = createInputApplicationSchema.safeParse({
      inputType,
      productName,
      quantity: Number(quantity),
      unit,
      appliedDate,
      preHarvestIntervalDays: Number(phiDays || '0'),
      notes: inputNotes,
    });
    if (!parsed.success) {
      setInputError(parsed.error.issues[0]?.message ?? 'Check input application fields.');
      return;
    }
    try {
      const saved = await recordInputMutation.mutateAsync({
        cropId: crop.id,
        payload: parsed.data,
      });
      setProductName('');
      setInputNotes('');
      onNotice(
        saved.input.preHarvestIntervalDays > 0
          ? `Recorded ${saved.input.productName}. Safe harvest date: ${saved.input.safeHarvestDate}.`
          : `Recorded ${saved.input.productName} application.`,
      );
    } catch (problem) {
      onError(problem);
    }
  }

  async function handleLoadPassport(harvestId: string) {
    setPassportLoadingId(harvestId);
    try {
      const res = await queryClient.fetchQuery({
        queryKey: croplandKeys.passport(harvestId),
        queryFn: ({ signal }) => getHarvestPassport(harvestId, signal),
      });
      setPassport(res.passport);
    } catch (problem) {
      onError(problem);
    } finally {
      setPassportLoadingId(null);
    }
  }

  return (
    <section className="border-[#1f4d2b]/12 grid gap-4 rounded-3xl border bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-[#1f4d2b]">
            Seasonal Schedule, Soil &amp; PHI Compliance, Timeline &amp; Batch Passport
          </h3>
          <p className="text-xs text-[#6b4423]">
            Operational agronomy controls and downstream traceability for {crop.cropName} (
            {crop.variety}).
          </p>
        </div>
        {phiStatus.clear ? (
          <span
            data-testid="phi-status-badge"
            className="rounded-full border border-[#4c8c3a]/40 bg-[#e6f3e3] px-3 py-1 text-xs font-semibold text-[#1f4d2b]"
          >
            PHI Clear for Harvest
          </span>
        ) : (
          <span
            data-testid="phi-status-badge"
            className="rounded-full border border-[#c8623a] bg-[#fceae3] px-3 py-1 text-xs font-semibold text-[#8d3e24]"
          >
            PHI Active · {phiStatus.remainingDays}d left ({phiStatus.blockingProduct} · Safe{' '}
            {phiStatus.latestSafeHarvestDate})
          </span>
        )}
      </div>

      <div
        role="tablist"
        aria-label="Crop agronomy and traceability views"
        className="flex flex-wrap gap-2 rounded-2xl bg-[#fbf6e9] p-1.5"
      >
        {(
          [
            { key: 'tasks', label: `Seasonal Tasks (${tasks.length})` },
            {
              key: 'soil_inputs',
              label: `Soil & Inputs (${soilReadings.length + inputs.length})`,
            },
            { key: 'timeline', label: 'Growth Timeline' },
            { key: 'passport', label: `Batch Passports (${harvests.length})` },
          ] as const
        ).map((item) => {
          const active = subTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(item.key)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                active
                  ? 'bg-[#1f4d2b] text-[#fbf6e9]'
                  : 'bg-transparent text-[#1f4d2b] hover:bg-white/80'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {subTab === 'tasks' ? (
        <div className="grid gap-4">
          {isCropFarmer && crop.growthStage !== 'harvested' ? (
            <form
              className="grid gap-3 rounded-2xl border border-[#1f4d2b]/10 bg-[#fbf6e9]/50 p-4"
              onSubmit={(e) => void handleCreateTask(e)}
            >
              <p className="text-xs font-bold uppercase tracking-wider text-[#1f4d2b]">
                Add Custom Field Task
              </p>
              {taskFormError ? (
                <p className="text-xs text-[#8d3e24]" role="alert">
                  {taskFormError}
                </p>
              ) : null}
              <div className="grid gap-2.5 sm:grid-cols-3">
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Category
                  <select
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-1.5 text-xs"
                    value={taskType}
                    onChange={(e) => setTaskType(e.target.value as TaskType)}
                  >
                    {Object.entries(TASK_TYPE_LABELS).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Task Title
                  <input
                    type="text"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-1.5 text-xs"
                    placeholder="e.g. Clear bund weed growth"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    required
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Due Date
                  <input
                    type="date"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-1.5 text-xs"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    required
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  className="min-w-0 flex-1 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-1.5 text-xs"
                  placeholder="Optional instructions"
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={taskBusy}
                  className="cursor-pointer rounded-full bg-[#1f4d2b] px-4 py-1.5 text-xs font-semibold text-[#fbf6e9] disabled:opacity-60"
                >
                  Add Task
                </button>
              </div>
            </form>
          ) : null}

          {tasks.length === 0 ? (
            <p className="text-xs text-[#6b4423]">No seasonal tasks scheduled for this crop yet.</p>
          ) : (
            <div className="grid gap-2.5">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1f4d2b]/10 bg-[#fbf6e9]/55 p-3 text-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-[#1f4d2b]">{task.title}</strong>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#6b4423]">
                        {TASK_TYPE_LABELS[task.taskType] ?? task.taskType}
                      </span>
                      {task.autoGenerated ? (
                        <span className="rounded-full bg-[#e9b949]/40 px-2 py-0.5 text-[10px] font-semibold text-[#1f4d2b]">
                          Auto Milestone
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[#6b4423]">
                      Due <strong>{task.dueDate}</strong>
                      {task.description ? ` · ${task.description}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-semibold ${
                        task.status === 'completed'
                          ? 'bg-[#e6f3e3] text-[#1f4d2b]'
                          : task.status === 'overdue'
                            ? 'bg-[#fceae3] text-[#8d3e24]'
                            : 'bg-[#fdf3d7] text-[#6b4423]'
                      }`}
                    >
                      {formatStatusBadge(task.status)}
                    </span>
                    {isCropFarmer && task.status !== 'completed' ? (
                      <button
                        type="button"
                        disabled={taskBusy}
                        onClick={() => void handleTransitionTask(task, 'completed')}
                        className="cursor-pointer rounded-full bg-[#1f4d2b] px-2.5 py-1 text-[11px] font-semibold text-[#fbf6e9]"
                      >
                        Complete
                      </button>
                    ) : null}
                    {isCropFarmer && task.status === 'completed' ? (
                      <button
                        type="button"
                        disabled={taskBusy}
                        onClick={() => void handleTransitionTask(task, 'pending')}
                        className="cursor-pointer rounded-full border border-[#1f4d2b]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1f4d2b]"
                      >
                        Reopen
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {subTab === 'soil_inputs' ? (
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="grid min-w-0 content-start gap-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[#1f4d2b]">
              Plot Soil Readings
            </p>
            {canRecordSoil && crop.landId ? (
              <form
                className="grid min-w-0 gap-2.5 rounded-2xl border border-[#1f4d2b]/10 bg-[#fbf6e9]/50 p-3.5"
                onSubmit={(e) => void handleRecordSoil(e)}
              >
                {soilError ? (
                  <p className="text-xs text-[#8d3e24]" role="alert">
                    {soilError}
                  </p>
                ) : null}
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Soil pH (0–14)
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="14"
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-1.5 text-xs"
                      value={phLevel}
                      onChange={(e) => setPhLevel(e.target.value)}
                      required
                    />
                  </label>
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Moisture (%)
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-1.5 text-xs"
                      value={moisturePct}
                      onChange={(e) => setMoisturePct(e.target.value)}
                      required
                    />
                  </label>
                </div>
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  NPK &amp; Soil Observations
                  <input
                    type="text"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-1.5 text-xs"
                    placeholder="e.g. Adequate K, low available N"
                    value={npkNotes}
                    onChange={(e) => setNpkNotes(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  disabled={soilBusy}
                  className="cursor-pointer rounded-full bg-[#1f4d2b] px-3.5 py-1.5 text-xs font-semibold text-[#fbf6e9] disabled:opacity-60"
                >
                  Record Soil Reading
                </button>
              </form>
            ) : null}

            {soilReadings.length === 0 ? (
              <p className="text-xs text-[#6b4423]">No soil readings logged yet.</p>
            ) : (
              soilReadings.map((reading) => (
                <div
                  key={reading.id}
                  className="rounded-2xl border border-[#1f4d2b]/10 bg-[#fbf6e9]/55 p-3 text-xs"
                >
                  <strong>
                    pH {reading.phLevel} · Moisture {reading.moisturePct}%
                  </strong>
                  {reading.npkNotes ? (
                    <p className="mt-0.5 text-[#6b4423]">{reading.npkNotes}</p>
                  ) : null}
                </div>
              ))
            )}
          </div>

          <div className="grid min-w-0 content-start gap-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[#1f4d2b]">
              Crop Input &amp; PHI Ledger
            </p>
            {isCropFarmer && crop.growthStage !== 'harvested' ? (
              <form
                className="grid min-w-0 gap-2.5 rounded-2xl border border-[#1f4d2b]/10 bg-[#fbf6e9]/50 p-3.5"
                onSubmit={(e) => void handleRecordInput(e)}
              >
                {inputError ? (
                  <p className="text-xs text-[#8d3e24]" role="alert">
                    {inputError}
                  </p>
                ) : null}
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Input Type
                    <select
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-1.5 text-xs"
                      value={inputType}
                      onChange={(e) => {
                        const next = e.target.value as InputType;
                        setInputType(next);
                        if (next === 'pesticide' && Number(phiDays) < 1) setPhiDays('14');
                      }}
                    >
                      {Object.entries(INPUT_TYPE_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Product Name
                    <input
                      type="text"
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-1.5 text-xs"
                      placeholder="e.g. Urea 46% / Mancozeb"
                      value={productName}
                      onChange={(e) => setProductName(e.target.value)}
                      required
                    />
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Quantity
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2 py-1.5 text-xs"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      required
                    />
                  </label>
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Unit
                    <select
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2 py-1.5 text-xs"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value as InputUnit)}
                    >
                      {INPUT_UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    PHI (Days)
                    <input
                      type="number"
                      min="0"
                      max="180"
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2 py-1.5 text-xs"
                      value={phiDays}
                      onChange={(e) => setPhiDays(e.target.value)}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Applied Date
                    <input
                      type="date"
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2 py-1.5 text-xs"
                      value={appliedDate}
                      onChange={(e) => setAppliedDate(e.target.value)}
                      required
                    />
                  </label>
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Notes
                    <input
                      type="text"
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2 py-1.5 text-xs"
                      placeholder="Target stage/pest"
                      value={inputNotes}
                      onChange={(e) => setInputNotes(e.target.value)}
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={inputBusy}
                  className="cursor-pointer rounded-full bg-[#1f4d2b] px-3.5 py-1.5 text-xs font-semibold text-[#fbf6e9] disabled:opacity-60"
                >
                  Log Input Application
                </button>
              </form>
            ) : null}

            {inputs.length === 0 ? (
              <p className="text-xs text-[#6b4423]">No input applications recorded yet.</p>
            ) : (
              inputs.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#1f4d2b]/10 bg-[#fbf6e9]/55 p-3 text-xs"
                >
                  <div className="flex flex-wrap justify-between gap-1">
                    <strong className="text-[#1f4d2b]">
                      {item.productName} ({item.quantity} {item.unit})
                    </strong>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold">
                      {INPUT_TYPE_LABELS[item.inputType]}
                    </span>
                  </div>
                  <p className="mt-1 text-[#6b4423]">
                    Applied {item.appliedDate}
                    {item.preHarvestIntervalDays > 0
                      ? ` · PHI ${item.preHarvestIntervalDays}d (Safe from ${item.safeHarvestDate})`
                      : ' · Zero PHI'}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {subTab === 'timeline' ? (
        <div className="grid gap-4">
          {!timeline ? (
            <p className="text-xs text-[#6b4423]">Loading multi-stage progression timeline…</p>
          ) : (
            <>
              <div className="grid gap-2.5 sm:grid-cols-4">
                {timeline.milestones.map((m) => (
                  <div
                    key={m.stage}
                    className={`rounded-2xl border p-3 text-xs ${
                      m.status === 'completed'
                        ? 'border-[#4c8c3a]/40 bg-[#e6f3e3]/60'
                        : m.status === 'current'
                          ? 'border-[#1f4d2b] bg-[#fbf6e9]'
                          : 'border-[#1f4d2b]/10 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <strong className="text-[#1f4d2b]">{m.label}</strong>
                      <span className="text-[10px] font-semibold uppercase text-[#6b4423]">
                        {m.status}
                      </span>
                    </div>
                    {m.reachedAt ? (
                      <span className="mt-0.5 block text-[11px] text-[#1f4d2b]">{m.reachedAt}</span>
                    ) : null}
                    <p className="mt-1 text-[11px] text-[#6b4423]">{m.summary}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#6b4423]">
                  Vigor, Lesion Coverage &amp; Forecast Progression ({timeline.trends.length})
                </p>
                {timeline.trends.length === 0 ? (
                  <p className="text-xs text-[#6b4423]">
                    Record growth observations above to populate multi-stage canopy trends.
                  </p>
                ) : (
                  timeline.trends.map((pt) => (
                    <div
                      key={pt.observationId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1f4d2b]/10 bg-[#fbf6e9]/55 p-3 text-xs"
                    >
                      <div>
                        <strong className="text-[#1f4d2b]">
                          {pt.observedDate} · {GROWTH_STAGE_LABELS[pt.stageObserved]}
                        </strong>
                        <span className="block text-[#6b4423]">
                          Vigor <strong>{pt.canopyVigorPct}%</strong> · Lesions{' '}
                          <strong>{pt.lesionCoveragePct}%</strong> ·{' '}
                          {formatStatusBadge(pt.issueType)}
                        </span>
                      </div>
                      <div className="text-right text-[#1f4d2b]">
                        <strong>{pt.predictedYieldKg.toLocaleString()} kg</strong>
                        <span className="block text-[11px] text-[#6b4423]">
                          Est. Harvest {pt.predictedHarvestDate}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      ) : null}

      {subTab === 'passport' ? (
        <div className="grid gap-4">
          {harvests.length === 0 ? (
            <p className="text-xs text-[#6b4423]">
              Record a harvest batch to generate its downstream Harvest Batch Passport for Market,
              Inventory, and Logistics handoff.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {harvests.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  disabled={passportLoadingId === h.id}
                  onClick={() => void handleLoadPassport(h.id)}
                  className="cursor-pointer rounded-full border border-[#1f4d2b] bg-[#fbf6e9] px-3.5 py-1.5 text-xs font-semibold text-[#1f4d2b]"
                >
                  {passportLoadingId === h.id
                    ? 'Loading passport…'
                    : `Inspect Passport · ${h.batchReference}`}
                </button>
              ))}
            </div>
          )}

          {activePassport ? (
            <article
              aria-label="Harvest Batch Passport"
              className="grid gap-3 rounded-2xl border-2 border-[#1f4d2b]/25 bg-[#fbf6e9]/70 p-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1f4d2b]/10 pb-2.5">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#6b4423]">
                    AgriTech Harvest Batch Passport v{activePassport.passportVersion}
                  </span>
                  <h4 className="text-base font-bold text-[#1f4d2b]">
                    Batch {activePassport.harvest.batchReference} · {activePassport.crop.cropName} (
                    {activePassport.crop.variety})
                  </h4>
                </div>
                <span
                  className={`rounded-full px-3 py-1 font-semibold ${
                    activePassport.healthHistory.readyForDownstream
                      ? 'bg-[#1f4d2b] text-[#fbf6e9]'
                      : 'bg-[#fceae3] text-[#8d3e24]'
                  }`}
                >
                  {activePassport.healthHistory.readyForDownstream
                    ? 'Cleared for Market & Logistics'
                    : 'Hold · Compliance Review'}
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl bg-white p-3">
                  <strong className="text-[#1f4d2b]">Origin &amp; Land Verification</strong>
                  <p className="mt-1 text-[#6b4423]">
                    {activePassport.plot.title} ({activePassport.plot.parcelReference}) · Deed{' '}
                    {activePassport.plot.deedReference}
                  </p>
                  <p className="text-[#6b4423]">
                    Status:{' '}
                    <strong>{formatStatusBadge(activePassport.plot.verificationStatus)}</strong>
                    {activePassport.plot.latestSoilReading
                      ? ` · Soil pH ${activePassport.plot.latestSoilReading.phLevel} (${activePassport.plot.latestSoilReading.moisturePct}% moisture)`
                      : ''}
                  </p>
                </div>

                <div className="rounded-xl bg-white p-3">
                  <strong className="text-[#1f4d2b]">Plan &amp; Yield Grade</strong>
                  <p className="mt-1 text-[#6b4423]">
                    {activePassport.cultivationPlan.title} ({activePassport.cultivationPlan.season}{' '}
                    · Score {activePassport.cultivationPlan.aiRecommendationScore}/100)
                  </p>
                  <p className="text-[#6b4423]">
                    Actual <strong>{activePassport.harvest.actualQtyKg.toLocaleString()} kg</strong>{' '}
                    · Grade <strong>{activePassport.harvest.qualityGrade}</strong> on{' '}
                    {activePassport.harvest.harvestDate}
                  </p>
                </div>

                <div className="rounded-xl bg-white p-3">
                  <strong className="text-[#1f4d2b]">Input &amp; PHI Compliance</strong>
                  <p className="mt-1 text-[#6b4423]">
                    {activePassport.inputCompliance.totalApplications} input(s),{' '}
                    {activePassport.inputCompliance.pesticideApplications} pesticide application(s)
                    ·{' '}
                    <strong>
                      {activePassport.inputCompliance.phiCompliantAtHarvest
                        ? 'PHI Elapsed & Compliant'
                        : 'PHI Violation'}
                    </strong>
                  </p>
                </div>

                <div className="rounded-xl bg-white p-3">
                  <strong className="text-[#1f4d2b]">Field Health &amp; Scouting</strong>
                  <p className="mt-1 text-[#6b4423]">
                    {activePassport.healthHistory.observationCount} inspection(s) · Max severity:{' '}
                    <strong>{formatStatusBadge(activePassport.healthHistory.maxSeverity)}</strong> ·
                    Final vigor {activePassport.healthHistory.latestCanopyVigorPct}%
                  </p>
                </div>
              </div>
            </article>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
