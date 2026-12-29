import { DashboardData } from "../../types/dashboard.types";

export const mockDashboardData: DashboardData =
{
  threshold: 0.9,

  overall_f1: 0.88,
  overall_precision: 0.91,
  overall_recall: 0.85,

  model_registered: false,

  poor_performing_devices: [
    "Device-A",
    "Device-D",
  ],

  poor_performing_classes: [
    "Slot-5",
    "Slot-8",
  ],

  recommendations: [
    "Increase training images for Device-A.",
    "Improve annotation quality for Slot-8.",
    "Add more validation samples.",
    "Review false-negative examples.",
    "Balance the dataset across devices.",
  ],

  kpi_device_ranking: [
    {
      device: "Device-B",
      f1: 0.95,
      precision: 0.96,
      recall: 0.94,
      tp: 240,
      fp: 5,
      fn: 10,
      gt: 250,
      test_images: 120,
    },
    {
      device: "Device-A",
      f1: 0.72,
      precision: 0.81,
      recall: 0.65,
      tp: 150,
      fp: 22,
      fn: 40,
      gt: 190,
      test_images: 90,
    },
  ],

  kpi_class_ranking: [
    {
      class: "Slot-8",
      f1: 0.64,
      precision: 0.72,
      recall: 0.58,
    },
    {
      class: "Slot-5",
      f1: 0.71,
      precision: 0.79,
      recall: 0.65,
    },
  ],

  kpi_per_class: {
    "Slot-5": {
      f1: 0.71,
      precision: 0.79,
      recall: 0.65,
      tp: 31,
      fp: 8,
      fn: 17,
    },

    "Slot-8": {
      f1: 0.64,
      precision: 0.72,
      recall: 0.58,
      tp: 28,
      fp: 9,
      fn: 20,
    },
  },

  kpi_device_metrics: {
    "Device-A": {
      f1: 0.72,
      precision: 0.81,
      recall: 0.65,
      tp: 150,
      fp: 22,
      fn: 40,
      gt: 190,

      test_images: 90,

      per_class: {
        "Slot-5": {
          tp: 14,
          fp: 4,
          fn: 8,
          gt: 22,
        },
        "Slot-8": {
          tp: 10,
          fp: 5,
          fn: 11,
          gt: 21,
        },
      },
    },

    "Device-B": {
      f1: 0.95,
      precision: 0.96,
      recall: 0.94,

      tp: 240,
      fp: 5,
      fn: 10,
      gt: 250,

      test_images: 120,

      per_class: {
        "Slot-5": {
          tp: 40,
          fp: 2,
          fn: 3,
          gt: 43,
        },
      },
    },
  },

  dataset_stats: {
    "Device-A": {
      image_counts: {
        Train: 120,
        Val: 30,
        Test: 25,
      },

      total_images: 175,

      num_classes: 12,

      total_annotations: 840,

      train_annotation_counts:
        {
          "Slot-5": 31,
          "Slot-8": 18,
        },
    },

    "Device-B": {
      image_counts: {
        Train: 300,
        Val: 50,
        Test: 40,
      },

      total_images: 390,

      num_classes: 12,

      total_annotations: 1800,

      train_annotation_counts:
        {
          "Slot-5": 90,
          "Slot-8": 76,
        },
    },
  },

  class_imbalance_report: {
    total_classes: 12,

    total_annotations: 2400,

    imbalance_ratio: 4.2,

    min_annotations_threshold:
      50,

    class_distribution: {
      "Slot-1": 180,
      "Slot-5": 35,
      "Slot-8": 18,
    },

    underrepresented: {
      "Slot-5": 35,
      "Slot-8": 18,
    },
  },

  root_cause_report: {
    "Device-A": {
      findings: [
        "Low annotation count.",
        "High false negatives.",
        "Poor image quality.",
      ],
    },
  },

  root_cause_llm_insight:
    "Device-A is primarily impacted by insufficient training annotations and poor image variety.",

  dataset_llm_insight:
    "Class imbalance exists across Slot-5 and Slot-8. Additional annotations are recommended.",
};