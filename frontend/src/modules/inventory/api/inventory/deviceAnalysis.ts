import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const modelType = url.searchParams.get("model_type");
    const device = url.searchParams.get("device");

    if (!modelType) {
      return NextResponse.json({ error: "model_type is required" }, { status: 400 });
    }

    // Helper to convert class_performance array into per_class map
    const toPerClass = (classPerf: any[] = []) => {
      const map: Record<string, any> = {};
      for (const c of classPerf) {
        map[c.class_name ?? c.class] = {
          tp: c.tp ?? 0,
          fp: c.fp ?? 0,
          fn: c.fn ?? 0,
          gt: c.gt ?? 0,
        };
      }
      return map;
    };

    const makeDevicePayload = (base: any) => {
      const selected = base.selected_device ?? (base.devices && base.devices[0]) ?? null;
      const deviceMetrics: Record<string, any> = {};

      // If base has a metrics object, attach it to the selected device key
      if (base.metrics && selected) {
        deviceMetrics[selected] = {
          ...base.metrics,
          per_class: toPerClass(base.class_performance),
        };
      }

      // Also, if base.class_performance exists but no metrics, build a minimal metrics entry
      if (!base.metrics && base.class_performance && selected) {
        deviceMetrics[selected] = {
          f1: 0,
          precision: 0,
          recall: 0,
          tp: 0,
          fp: 0,
          fn: 0,
          gt: 0,
          test_images: 0,
          per_class: toPerClass(base.class_performance),
        };
      }

      return {
        device_metrics: deviceMetrics,
        devices: base.devices ?? [],
        selected_device: selected,
        dataset_summary: base.dataset_summary ?? null,
        root_cause_findings: base.root_cause_findings ?? [],
        metrics: base.metrics ?? null,
      };
    };

    const master1 = makeDevicePayload({
      pipeline_run_id: "pipeline-20260930-153020-f0413f23",
      model_name: "master1",
      devices: ["Cisco ASR-920-24SZ-M"],
      selected_device: "Cisco ASR-920-24SZ-M",
      metrics: {
        f1: 0,
        precision: 0,
        recall: 0,
        tp: 0,
        fp: 0,
        fn: 2,
        gt: 2,
        test_images: 2,
      },
      threshold: 0.8,
      dataset_summary: {
        image_counts: { Train: 210, Val: 15, Test: 2 },
        total_images: 227,
        num_classes: 1,
        total_annotations: 227,
      },
      class_performance: [
        {
          class_name: "Cisco ASR-920-24SZ-M",
          f1: 0,
          precision: 0,
          recall: 0,
          tp: 0,
          fp: 0,
          fn: 2,
          gt: 2,
          train_annotations: 210,
          status: "poor",
        },
      ],
      root_cause_findings: [
        "High miss rate – model fails to detect 100% of objects (FN=2, GT=2)",
        "Classes with >50% miss rate in this device: ['Cisco ASR-920-24SZ-M (miss-rate=100%, train_anns=210)']",
      ],
    });

    const master2 = makeDevicePayload({
      pipeline_run_id: "pipeline-20260930-160945-6afec24a",
      model_name: "master2",
      devices: ["Adva R7 SH7 (1)", "Cisco ASR-920-24SZ-M"],
      selected_device: "Adva R7 SH7 (1)",
      metrics: {
        f1: 1,
        precision: 1,
        recall: 1,
        tp: 43,
        fp: 0,
        fn: 0,
        gt: 43,
        test_images: 2,
      },
      threshold: 0.8,
      dataset_summary: {
        image_counts: { Train: 165, Val: 15, Test: 2 },
        total_images: 182,
        num_classes: 5,
        total_annotations: 5332,
      },
      class_performance: [
        { class_name: "1", f1: 1, precision: 1, recall: 1, tp: 1, fp: 0, fn: 0, gt: 1, train_annotations: 90, status: "good" },
        { class_name: "2", f1: 1, precision: 1, recall: 1, tp: 7, fp: 0, fn: 0, gt: 7, train_annotations: 765, status: "good" },
        { class_name: "3", f1: 1, precision: 1, recall: 1, tp: 14, fp: 0, fn: 0, gt: 14, train_annotations: 1095, status: "good" },
        { class_name: "4", f1: 1, precision: 1, recall: 1, tp: 7, fp: 0, fn: 0, gt: 7, train_annotations: 1194, status: "good" },
        { class_name: "CP", f1: 1, precision: 1, recall: 1, tp: 14, fp: 0, fn: 0, gt: 14, train_annotations: 1815, status: "good" },
      ],
      root_cause_findings: [],
    });

    const downstream = makeDevicePayload({
      pipeline_run_id: "pipeline-20261001-135825-ba2e2000",
      model_name: "downstream",
      devices: ["Nokia 1830 PSS 32"],
      selected_device: device ?? "Nokia 1830 PSS 32",
      metrics: {
        f1: 0.881,
        precision: 0.929,
        recall: 0.839,
        tp: 26,
        fp: 2,
        fn: 5,
        gt: 31,
        test_images: 3,
      },
      threshold: 0.8,
      dataset_summary: {
        image_counts: { Train: 270, Val: 20, Test: 3 },
        total_images: 293,
        num_classes: 18,
        total_annotations: 3736,
      },
      class_performance: [
        { class_name: "130SCX10$Nokia1830PSS32", f1: 0, precision: 0, recall: 0, tp: 0, fp: 0, fn: 1, gt: 1, train_annotations: 75, status: "poor" },
        { class_name: "Nokia 1830 PSS 32", f1: 0, precision: 0, recall: 0, tp: 0, fp: 0, fn: 3, gt: 3, train_annotations: 270, status: "poor" },
        { class_name: "PSS32-USRPNL$Nokia1830PSS32", f1: 0.6666666666666666, precision: 0.5, recall: 1, tp: 1, fp: 1, fn: 0, gt: 1, train_annotations: 45, status: "poor" },
        { class_name: "WR8-88$Nokia1830PSS32", f1: 0.8, precision: 1, recall: 0.6666666666666666, tp: 2, fp: 0, fn: 1, gt: 3, train_annotations: 165, status: "good" },
        { class_name: "PSS32-EC$Nokia1830PSS32", f1: 0.923076923076923, precision: 0.8571428571428571, recall: 1, tp: 6, fp: 1, fn: 0, gt: 6, train_annotations: 540, status: "good" },
      ],
      root_cause_findings: [],
    });

    let result: any = null;
    if (modelType === "master1") result = master1;
    else if (modelType === "master2") result = master2;
    else if (modelType === "downstream") result = downstream;
    else return NextResponse.json({ error: `unknown model_type ${modelType}` }, { status: 400 });

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
