"use client";

import {
  type ChangeEvent,
  type ReactNode,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Cloud,
  Database,
  FolderOpen,
  Layers3,
  Loader2,
  Play,
  Tag,
  Upload,
  X,
} from "lucide-react";

import {
  imageAnalyzerApi,
  type ScanDatasetResponse,
} from "../../services/imageAnalyzerApi";
import type {
  DatasetModel,
  ImageAnalyzerConfig,
  ModelType,
  SourceType,
} from "../../types/imageAnalyzer";

export type { ImageAnalyzerConfig } from "../../types/imageAnalyzer";

interface SetupWizardProps {
  initialConfiguration?: ImageAnalyzerConfig;
  isStarting?: boolean;
  onStart: (
    configId: string,
    configuration: ImageAnalyzerConfig,
  ) => void | Promise<void>;
}

type DirectoryInputAttributes = {
  webkitdirectory: string;
  directory: string;
};

const DEFAULT_SUBSCRIPTION_ID = "fe7b287b-eefe-41e6-a4ac-178c1c35c152";
const DEFAULT_AZURE_INPUT_PATH = "raw-images/ui-raw-20260928-174153-c17e9516";

const DEFAULT_CONFIGURATION: ImageAnalyzerConfig = {
  data_path: "",
  source_type: "local",
  model_type: "master2",
  keep_labels: [],
  per_device_keep_labels: {},
  subscription: DEFAULT_SUBSCRIPTION_ID,
};

const WIZARD_STEPS = [
  { id: "dataset", label: "Dataset", icon: Database },
  { id: "model", label: "Model", icon: Layers3 },
  { id: "classes", label: "Classes", icon: Tag },
  { id: "subscription", label: "Azure", icon: Cloud },
  { id: "review", label: "Review", icon: CheckCircle2 },
] as const;

const MODEL_LABELS: Record<string, string> = {
  master1: "Master Model 1",
  master2: "Master Model 2",
  downstream: "Downstream Model",
};

function createInitialConfiguration(
  initialConfiguration?: ImageAnalyzerConfig,
): ImageAnalyzerConfig {
  return {
    ...DEFAULT_CONFIGURATION,
    ...initialConfiguration,
    data_path: initialConfiguration?.data_path ?? "",
    keep_labels: [],
    per_device_keep_labels: {},
    subscription:
      initialConfiguration?.subscription?.trim() || DEFAULT_SUBSCRIPTION_ID,
  };
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(
    new Set(values.map((value) => value.trim()).filter(Boolean)),
  );
}

function getFolderName(files: File[]): string {
  const firstFile = files[0];
  return firstFile?.webkitRelativePath?.split("/")[0] || firstFile?.name || "";
}

function getTotalFileSize(files: File[]): number {
  return files.reduce((total, file) => total + file.size, 0);
}

function formatBytes(size: number): string {
  if (!size) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(
    Math.floor(Math.log(size) / Math.log(1024)),
    units.length - 1,
  );
  return `${(size / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export default function SetupWizard({
  initialConfiguration,
  isStarting = false,
  onStart,
}: SetupWizardProps) {
  const wizardTopRef = useRef<HTMLElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);

  const [currentStep, setCurrentStep] = useState(0);
  const [configuration, setConfiguration] = useState<ImageAnalyzerConfig>(() =>
    createInitialConfiguration(initialConfiguration),
  );
  const [configId, setConfigId] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [scannedDataset, setScannedDataset] =
    useState<ScanDatasetResponse | null>(null);
  const [availableModels, setAvailableModels] = useState<DatasetModel[]>([]);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [classCounts, setClassCounts] = useState<Record<string, number>>({});
  const [isStepLoading, setIsStepLoading] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);

  const busy = isStarting || isStepLoading;
  const folderName = useMemo(
    () => getFolderName(selectedFiles),
    [selectedFiles],
  );
  const pendingFolderName = useMemo(
    () => getFolderName(pendingFiles),
    [pendingFiles],
  );
  const selectedModelTitle = useMemo(() => {
    const model = availableModels.find(
      (item) => item.model_type === configuration.model_type,
    );
    return (
      model?.display_name ||
      MODEL_LABELS[configuration.model_type] ||
      configuration.model_type
    );
  }, [availableModels, configuration.model_type]);

  const canContinue = useMemo(() => {
    if (currentStep === 0) {
      return configuration.source_type === "local"
        ? selectedFiles.length > 0
        : Boolean(configuration.data_path.trim());
    }
    if (currentStep === 1) return Boolean(configId && configuration.model_type);
    if (currentStep === 2) {
      return Boolean(configId && configuration.keep_labels.length > 0);
    }
    if (currentStep === 3) {
      return Boolean(configId && configuration.subscription.trim());
    }
    return currentStep === 4;
  }, [configId, configuration, currentStep, selectedFiles.length]);

  const scrollToWizard = useCallback(() => {
    window.requestAnimationFrame(() => {
      wizardTopRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  }, []);

  const changeStep = useCallback(
    (step: number) => {
      setCurrentStep(Math.min(Math.max(step, 0), WIZARD_STEPS.length - 1));
      setStepError(null);
      scrollToWizard();
    },
    [scrollToWizard],
  );

  const clearNativeFolderInput = useCallback(() => {
    if (folderInputRef.current) folderInputRef.current.value = "";
  }, []);

  const resetDependentState = useCallback(() => {
    setConfigId("");
    setScannedDataset(null);
    setAvailableModels([]);
    setAvailableClasses([]);
    setClassCounts({});
    setConfiguration((previous) => ({
      ...previous,
      model_type: "master2",
      keep_labels: [],
      per_device_keep_labels: {},
    }));
  }, []);

  const handleSourceChange = async (sourceType: SourceType) => {
    if (busy) return;
    setStepError(null);
    setSelectedFiles([]);
    setPendingFiles([]);
    setShowFolderModal(false);
    clearNativeFolderInput();
    resetDependentState();
    setConfiguration((previous) => ({
      ...previous,
      source_type: sourceType,
      data_path: "",
      keep_labels: [],
      per_device_keep_labels: {},
    }));

    if (sourceType === "local") return;

    setIsStepLoading(true);
    try {
      const path = await imageAnalyzerApi.getSetupInputPath();
      setConfiguration((previous) => ({
        ...previous,
        source_type: "azure",
        data_path: path.trim() || DEFAULT_AZURE_INPUT_PATH,
      }));
    } catch (cause) {
      setConfiguration((previous) => ({
        ...previous,
        source_type: "azure",
        data_path: DEFAULT_AZURE_INPUT_PATH,
      }));
      setStepError(
        cause instanceof Error
          ? cause.message
          : "Unable to load the saved Azure input path.",
      );
    } finally {
      setIsStepLoading(false);
    }
  };

  const handleFolderSelection = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    setPendingFiles(files);
    setShowFolderModal(true);
    setStepError(null);
  };

  const cancelFolderSelection = () => {
    setPendingFiles([]);
    setShowFolderModal(false);
    clearNativeFolderInput();
  };

  const confirmFolderSelection = () => {
    const selectedFolderName = getFolderName(pendingFiles).trim();
    if (!selectedFolderName) {
      setStepError("Unable to determine the selected folder name.");
      cancelFolderSelection();
      return;
    }

    setSelectedFiles(pendingFiles);
    setPendingFiles([]);
    setShowFolderModal(false);
    resetDependentState();
    setConfiguration((previous) => ({
      ...previous,
      source_type: "local",
      data_path: selectedFolderName,
      keep_labels: [],
      per_device_keep_labels: {},
    }));
  };

  const clearSelectedFolder = () => {
    if (busy) return;
    setSelectedFiles([]);
    setPendingFiles([]);
    clearNativeFolderInput();
    resetDependentState();
    setConfiguration((previous) => ({
      ...previous,
      data_path: "",
      keep_labels: [],
      per_device_keep_labels: {},
    }));
  };

  const toggleClass = (className: string) => {
    if (busy) return;
    setConfiguration((previous) => ({
      ...previous,
      keep_labels: previous.keep_labels.includes(className)
        ? previous.keep_labels.filter((item) => item !== className)
        : [...previous.keep_labels, className],
    }));
  };

  const loadModels = async (activeConfigId: string) => {
    changeStep(1);
    const response = await imageAnalyzerApi.getAvailableModels(activeConfigId);
    if (!response.models.length) {
      throw new Error("No models were returned for the configured dataset.");
    }
    const modelType =
      response.defaultModelType ?? response.models[0]?.model_type;
    if (!modelType) throw new Error("The model API returned no valid model.");
    setAvailableModels(response.models);
    setConfiguration((previous) => ({
      ...previous,
      model_type: modelType,
      keep_labels: [],
      per_device_keep_labels: {},
    }));
  };

  const handleContinue = async () => {
    if (!canContinue || busy) return;
    setIsStepLoading(true);
    setStepError(null);

    try {
      if (currentStep === 0) {
        if (configuration.source_type === "local") {
          const scan = await imageAnalyzerApi.scanDataset(selectedFiles, {
            configId: configId || undefined,
            subscriptionId: configuration.subscription,
          });
          const returnedConfigId = scan.configId.trim();
          if (!returnedConfigId) {
            throw new Error("The scan API did not return config_id.");
          }
          setConfigId(returnedConfigId);
          setScannedDataset(scan);
          setConfiguration((previous) => ({
            ...previous,
            data_path: scan.inputPaths[0]?.trim() || previous.data_path,
            subscription: scan.subscriptionId.trim() || previous.subscription,
            model_type: scan.modelType.trim()
              ? (scan.modelType as ModelType)
              : previous.model_type,
            // Classes must always start unselected for a new analysis.
            keep_labels: [],
            per_device_keep_labels: {},
          }));
          await loadModels(returnedConfigId);
          return;
        }

        if (!configId) {
          throw new Error(
            "No config ID is available for the Azure dataset workflow.",
          );
        }
        await imageAnalyzerApi.saveSetupInput({
          configId,
          inputPaths: configuration.data_path.trim(),
          sourceType: "azure",
          subscriptionId: configuration.subscription,
        });
        await loadModels(configId);
        return;
      }

      if (currentStep === 1) {
        if (!configId) throw new Error("Configuration ID is missing.");
        await imageAnalyzerApi.saveSelectedModel(
          configId,
          configuration.model_type,
        );
        const annotations =
          await imageAnalyzerApi.getAvailableAnnotations(configId);
        setConfigId(annotations.configId || configId);
        setAvailableClasses(uniqueStrings(annotations.availableClasses));
        setClassCounts(annotations.classCounts);
        setConfiguration((previous) => ({
          ...previous,
          // Ignore backend keep_labels. The user must select classes manually.
          keep_labels: [],
          per_device_keep_labels: {},
        }));
        changeStep(2);
        return;
      }

      if (currentStep === 2) {
        if (!configId) throw new Error("Configuration ID is missing.");
        await imageAnalyzerApi.saveSelectedAnnotations(
          configId,
          configuration.keep_labels,
        );
        try {
          const subscription =
            await imageAnalyzerApi.getSubscriptionId(configId);
          setConfiguration((previous) => ({
            ...previous,
            subscription:
              subscription.trim() ||
              previous.subscription ||
              DEFAULT_SUBSCRIPTION_ID,
          }));
        } catch {
          // Keep the configured subscription if retrieval is unavailable.
        }
        changeStep(3);
        return;
      }

      if (currentStep === 3) {
        changeStep(4);
      }
    } catch (cause) {
      setStepError(
        cause instanceof Error
          ? cause.message
          : "Unable to complete this step.",
      );
      scrollToWizard();
    } finally {
      setIsStepLoading(false);
    }
  };

  const handleStart = async () => {
    if (busy || !canContinue) return;
    try {
      if (!configId.trim()) throw new Error("Configuration ID is missing.");
      await onStart(configId.trim(), {
        ...configuration,
        data_path: configuration.data_path.trim(),
        keep_labels: uniqueStrings(configuration.keep_labels),
        subscription: configuration.subscription.trim(),
      });
    } catch (cause) {
      setStepError(
        cause instanceof Error
          ? cause.message
          : "Unable to start the pipeline.",
      );
      scrollToWizard();
    }
  };

  return (
    <>
      <section
        ref={wizardTopRef}
        className="scroll-mt-[145px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Pipeline setup
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Configure the dataset, model, classes, and Azure subscription.
              </p>
            </div>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              Step {currentStep + 1} of {WIZARD_STEPS.length}
            </span>
          </div>

          <div className="mt-3 hidden items-start sm:flex">
            {WIZARD_STEPS.map((step, index) => {
              const Icon = step.icon;
              const complete = index < currentStep;
              const active = index === currentStep;
              return (
                <div
                  key={step.id}
                  className={
                    index < WIZARD_STEPS.length - 1
                      ? "flex flex-1 items-start"
                      : "flex items-start"
                  }
                >
                  <button
                    type="button"
                    disabled={index > currentStep || busy}
                    onClick={() => changeStep(index)}
                    aria-current={active ? "step" : undefined}
                    className="flex min-w-[70px] flex-col items-center disabled:cursor-not-allowed"
                  >
                    <span
                      className={[
                        "flex h-7 w-7 items-center justify-center rounded-full border-2",
                        complete
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : active
                            ? "border-orange-500 bg-orange-500 text-white"
                            : "border-slate-300 bg-white text-slate-400",
                      ].join(" ")}
                    >
                      {complete ? <Check size={12} /> : <Icon size={13} />}
                    </span>
                    <span className="mt-1 text-[11px] font-semibold text-slate-700">
                      {step.label}
                    </span>
                  </button>
                  {index < WIZARD_STEPS.length - 1 && (
                    <div className="mt-3.5 h-0.5 flex-1 bg-slate-200">
                      <div
                        className={`h-full bg-emerald-500 ${
                          index < currentStep ? "w-full" : "w-0"
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="px-4 py-4">
          {stepError && (
            <ErrorAlert
              message={stepError}
              onDismiss={() => setStepError(null)}
            />
          )}

          {currentStep === 0 && (
            <DatasetStep
              configuration={configuration}
              busy={busy}
              folderInputRef={folderInputRef}
              selectedFiles={selectedFiles}
              folderName={folderName}
              scannedDataset={scannedDataset}
              onSourceChange={handleSourceChange}
              onFolderSelection={handleFolderSelection}
              onClearFolder={clearSelectedFolder}
              onAzurePathChange={(value) =>
                setConfiguration((previous) => ({
                  ...previous,
                  data_path: value,
                }))
              }
            />
          )}

          {currentStep === 1 && (
            <ModelStep
              configId={configId}
              models={availableModels}
              selectedModel={configuration.model_type}
              busy={busy}
              onSelect={(modelType) => {
                setConfiguration((previous) => ({
                  ...previous,
                  model_type: modelType,
                  keep_labels: [],
                  per_device_keep_labels: {},
                }));
                setAvailableClasses([]);
                setClassCounts({});
              }}
            />
          )}

          {currentStep === 2 && (
            <ClassesStep
              modelTitle={selectedModelTitle}
              classes={availableClasses}
              selectedClasses={configuration.keep_labels}
              counts={classCounts}
              busy={busy}
              onToggle={toggleClass}
            />
          )}

          {currentStep === 3 && (
            <div>
              <StepHeading
                icon={<Cloud size={15} />}
                title="Azure subscription"
                description="Review the subscription used by this configuration."
              />
              <input
                value={configuration.subscription}
                disabled
                className="mt-3 min-h-9 w-full rounded-md border border-slate-300 bg-slate-100 px-3 py-2 text-xs text-slate-700"
              />
            </div>
          )}

          {currentStep === 4 && (
            <div>
              <StepHeading
                icon={<CheckCircle2 size={15} />}
                title="Review configuration"
                description="Confirm all values before starting the pipeline."
              />
              <div className="mt-3 overflow-hidden rounded-lg border border-slate-200">
                <ReviewRow label="Config ID" value={configId} />
                <ReviewRow label="Input" value={configuration.data_path} />
                <ReviewRow label="Model" value={selectedModelTitle} />
                <ReviewRow
                  label="Classes"
                  value={configuration.keep_labels.join(", ")}
                />
                <ReviewRow
                  label="Subscription"
                  value={configuration.subscription}
                  last
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-between border-t border-slate-200 p-3">
          <button
            type="button"
            disabled={currentStep === 0 || busy}
            onClick={() => changeStep(currentStep - 1)}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40"
          >
            <ArrowLeft size={14} /> Back
          </button>

          {currentStep < WIZARD_STEPS.length - 1 ? (
            <button
              type="button"
              disabled={!canContinue || busy}
              onClick={() => void handleContinue()}
              className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:bg-slate-300"
            >
              {isStepLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <ArrowRight size={14} />
              )}
              {isStepLoading ? "Processing..." : "Continue"}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStart()}
              className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:bg-slate-300"
            >
              {isStarting ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Play size={14} />
              )}
              {isStarting ? "Starting..." : "Start pipeline"}
            </button>
          )}
        </div>
      </section>

      {showFolderModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-bold text-slate-900">
                Confirm dataset folder
              </h2>
            </div>
            <div className="space-y-3 px-5 py-4">
              <ReviewRow label="Folder" value={pendingFolderName} />
              <ReviewRow label="Files" value={String(pendingFiles.length)} />
              <ReviewRow
                label="Size"
                value={formatBytes(getTotalFileSize(pendingFiles))}
                last
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 p-4">
              <button
                type="button"
                onClick={cancelFolderSelection}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                ref={confirmButtonRef}
                type="button"
                onClick={confirmFolderSelection}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
              >
                Confirm folder
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function DatasetStep({
  configuration,
  busy,
  folderInputRef,
  selectedFiles,
  folderName,
  scannedDataset,
  onSourceChange,
  onFolderSelection,
  onClearFolder,
  onAzurePathChange,
}: {
  configuration: ImageAnalyzerConfig;
  busy: boolean;
  folderInputRef: React.RefObject<HTMLInputElement | null>;
  selectedFiles: File[];
  folderName: string;
  scannedDataset: ScanDatasetResponse | null;
  onSourceChange: (source: SourceType) => void;
  onFolderSelection: (event: ChangeEvent<HTMLInputElement>) => void;
  onClearFolder: () => void;
  onAzurePathChange: (value: string) => void;
}) {
  return (
    <div>
      <StepHeading
        icon={<FolderOpen size={15} />}
        title="Select training data"
        description="Upload a local folder or configure an Azure Blob folder."
      />
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <SelectionCard
          selected={configuration.source_type === "local"}
          disabled={busy}
          icon={<Upload size={15} />}
          title="Local folder"
          description="Upload image and XML files using the scan API."
          onClick={() => onSourceChange("local")}
        />
        <SelectionCard
          selected={configuration.source_type === "azure"}
          disabled={busy}
          icon={<Cloud size={15} />}
          title="Azure Blob"
          description="Use an existing Blob container and folder."
          onClick={() => onSourceChange("azure")}
        />
      </div>

      {configuration.source_type === "local" ? (
        <div className="mt-3">
          <input
            ref={folderInputRef}
            id="dataset-folder"
            type="file"
            multiple
            disabled={busy}
            onChange={onFolderSelection}
            className="sr-only"
            {...({
              webkitdirectory: "",
              directory: "",
            } as DirectoryInputAttributes)}
          />
          <label
            htmlFor="dataset-folder"
            className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center hover:border-emerald-400 hover:bg-emerald-50"
          >
            <Upload size={22} className="text-emerald-600" />
            <span className="mt-2 text-xs font-semibold text-slate-800">
              Select dataset folder
            </span>
            <span className="mt-1 text-[11px] text-slate-500">
              Image and XML files retain their relative paths.
            </span>
          </label>

          {!!selectedFiles.length && (
            <SelectedFolderCard
              folderName={folderName}
              fileCount={selectedFiles.length}
              totalSize={getTotalFileSize(selectedFiles)}
              disabled={busy}
              onClear={onClearFolder}
            />
          )}

          {scannedDataset && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[10px] text-emerald-700">
              <p className="text-xs font-semibold text-emerald-900">
                Dataset scanned successfully
              </p>
              <p className="mt-1 break-all">
                Config ID: {scannedDataset.configId}
              </p>
              <p className="mt-1">
                Scanned files: {scannedDataset.datasetSummary.scannedFiles}
              </p>
            </div>
          )}
        </div>
      ) : (
        <label className="mt-3 block">
          <span className="text-[11px] font-semibold text-slate-700">
            Azure Blob path
          </span>
          <input
            value={configuration.data_path}
            disabled={busy}
            onChange={(event) => onAzurePathChange(event.target.value)}
            className="mt-1 min-h-9 w-full rounded-md border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </label>
      )}
    </div>
  );
}

function ModelStep({
  configId,
  models,
  selectedModel,
  busy,
  onSelect,
}: {
  configId: string;
  models: DatasetModel[];
  selectedModel: ModelType;
  busy: boolean;
  onSelect: (model: ModelType) => void;
}) {
  return (
    <div>
      <StepHeading
        icon={<Layers3 size={15} />}
        title="Choose a model"
        description={`Config ID: ${configId || "Not available"}`}
      />
      {models.length ? (
        <div className="mt-3 grid gap-2.5 md:grid-cols-3">
          {models.map((model) => (
            <SelectionCard
              key={model.model_type}
              selected={selectedModel === model.model_type}
              disabled={busy}
              icon={<Layers3 size={15} />}
              title={model.display_name || model.model_type}
              description={
                model.description || "Use this model for the dataset."
              }
              onClick={() => onSelect(model.model_type as ModelType)}
            />
          ))}
        </div>
      ) : (
        <EmptyState message="No models are available for this dataset." />
      )}
    </div>
  );
}

function ClassesStep({
  modelTitle,
  classes,
  selectedClasses,
  counts,
  busy,
  onToggle,
}: {
  modelTitle: string;
  classes: string[];
  selectedClasses: string[];
  counts: Record<string, number>;
  busy: boolean;
  onToggle: (className: string) => void;
}) {
  return (
    <div>
      <StepHeading
        icon={<Tag size={15} />}
        title="Select classes"
        description={`Choose labels for ${modelTitle}. No classes are selected by default.`}
      />
      {classes.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
            {classes.map((className) => {
            const selected = selectedClasses.includes(className);
            return (
              <button
                key={className}
                type="button"
                disabled={busy}
                onClick={() => onToggle(className)}
                aria-pressed={selected}
                className={[
                  "rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200",
                  selected
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
                ].join(" ")}
              >
                {selected && <Check size={11} className="mr-1 inline-block" />}
                {className}
                {typeof counts[className] === "number" &&
                  ` (${counts[className]})`}
              </button>
            );
          })}
        </div>
      ) : (
        <EmptyState message="No classes were returned." />
      )}
    </div>
  );
}

function StepHeading({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <div className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-100 text-emerald-700">
        <div className="h-4 w-4 text-emerald-700">{icon}</div>
      </div>
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <p className="mt-0 text-[11px] text-slate-500">{description}</p>
      </div>
    </div>
  );
}

function SelectionCard({
  selected,
  disabled,
  icon,
  title,
  description,
  onClick,
}: {
  selected: boolean;
  disabled?: boolean;
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={[
        "relative min-h-[56px] sm:min-h-[76px] rounded-lg border px-3 py-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200",
        selected
          ? "border-emerald-500 bg-emerald-50"
          : "border-slate-200 bg-white hover:bg-slate-50",
        disabled ? "cursor-not-allowed opacity-60" : "",
      ].join(" ")}
    >
      {selected && (
        <Check className="absolute right-2 top-2 h-3 w-3 text-emerald-600" />
      )}
      <div className="text-emerald-700 h-4 w-4">{icon}</div>
      <p className="mt-1 text-[11px] font-semibold text-slate-900">{title}</p>
      <p className="mt-0 text-[10px] text-slate-500 truncate">{description}</p>
    </button>
  );
}

function SelectedFolderCard({
  folderName,
  fileCount,
  totalSize,
  disabled,
  onClear,
}: {
  folderName: string;
  fileCount: number;
  totalSize: number;
  disabled: boolean;
  onClear: () => void;
}) {
  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-slate-900">
            {folderName}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {fileCount} files, {formatBytes(totalSize)}
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={onClear}
          aria-label="Remove selected folder"
          className="rounded-md p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-50"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

function ErrorAlert({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
      <div className="flex items-start gap-2">
        <AlertCircle size={15} className="mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
      <button type="button" onClick={onDismiss} aria-label="Dismiss error">
        <X size={14} />
      </button>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
      {message}
    </div>
  );
}

function ReviewRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <div
      className={[
        "grid gap-1 px-3 py-2.5 text-[11px] sm:grid-cols-[120px_1fr]",
        !last ? "border-b border-slate-200" : "",
      ].join(" ")}
    >
      <span className="font-semibold text-slate-600">{label}</span>
      <span className="break-all text-slate-900">
        {value || "Not provided"}
      </span>
    </div>
  );
}
