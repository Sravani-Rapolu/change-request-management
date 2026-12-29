import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const modelType = url.searchParams.get("model_type");
    const device = url.searchParams.get("device");
    const className = url.searchParams.get("class_name");

    if (!modelType) {
      return NextResponse.json({ error: "model_type is required" }, { status: 400 });
    }

    // Sample master1 response
    const master1 = {
      pipeline_run_id: "pipeline-20260930-153020-f0413f23",
      selected_device: null,
      model_name: "master1",
      classes: ["Cisco ASR-920-24SZ-M"],
      selected_class: className ?? "Cisco ASR-920-24SZ-M",
      metrics: {
        f1: 0.667,
        precision: 1,
        recall: 0.5,
        tp: 1,
        fp: 0,
        fn: 1,
        gt: 2,
        pred: 1,
      },
      device_ranking: [
        {
          device: "Cisco ASR-920-24SZ-M",
          f1: 0,
          precision: 0,
          recall: 0,
          tp: 0,
          fp: 0,
          fn: 2,
          gt: 2,
          pred: 0,
          train_annotations: 210,
        },
      ],
      dataset_summary: {
        train_annotations: 210,
        underrepresented: false,
        min_annotations_threshold: 50,
      },
      threshold: 0.8,
      // include device_metrics map so UI can show per-device per-class breakdown
      device_metrics: {
        "Cisco ASR-920-24SZ-M": {
          per_class: {
            "Cisco ASR-920-24SZ-M": {
              tp: 0,
              fp: 0,
              fn: 2,
              gt: 2,
            },
          },
        },
      },
      data_sources: {},
    };

    const master2 = {
      pipeline_run_id: "pipeline-20260930-160945-6afec24a",
      selected_device: null,
      model_name: "master2",
      classes: ["1", "2", "3", "4", "CP"],
      selected_class: className ?? "1",
      metrics: { f1: 1, precision: 1, recall: 1, tp: 1, fp: 0, fn: 0, gt: 1, pred: 1 },
      device_ranking: [
        {
          device: "Adva R7 SH7 (1)",
          f1: 1,
          precision: 1,
          recall: 1,
          tp: 1,
          fp: 0,
          fn: 0,
          gt: 1,
          pred: 1,
          train_annotations: 90,
        },
      ],
      dataset_summary: { train_annotations: 90, underrepresented: false, min_annotations_threshold: 50 },
      threshold: 0.8,
      device_metrics: {
        "Adva R7 SH7 (1)": {
          per_class: {
            "1": { tp: 1, fp: 0, fn: 0, gt: 1 },
          },
        },
      },
      data_sources: {},
    };

    const downstream = {
      pipeline_run_id: "pipeline-20261001-135825-ba2e2000",
      selected_device: device ?? "Nokia 1830 PSS 32",
      model_name: "downstream",
      classes: [
        "11DPM8$Nokia1830PSS32",
        "11QPA4$Nokia1830PSS32",
        "130SCX10$Nokia1830PSS32",
        "260SCX2$Nokia1830PSS32",
        "AM2****$Nokia1830PSS32",
        "ES",
        "IROADM$Nokia1830PSS32",
        "IROADM9$Nokia1830PSS32",
        "MESH4$Nokia1830PSS32",
        "Nokia 1830 PSS 32",
        "OPSB$Nokia1830PSS32",
        "PSS32-EC$Nokia1830PSS32",
        "PSS32-PFDC70$Nokia1830PSS32",
        "PSS32-USRPNL$Nokia1830PSS32",
        "S13X100R$Nokia1830PSS32",
        "S2AD200H$Nokia1830PSS32",
        "WR8-88$Nokia1830PSS32",
        "WTOCM$Nokia1830PSS32",
      ],
      selected_class: className ?? "130SCX10$Nokia1830PSS32",
      metrics: { f1: 0, precision: 0, recall: 0, tp: 0, fp: 0, fn: 1, gt: 1, pred: 0 },
      device_ranking: [
        {
          device: "Nokia 1830 PSS 32",
          f1: 0,
          precision: 0,
          recall: 0,
          tp: 0,
          fp: 0,
          fn: 1,
          gt: 1,
          pred: 0,
          train_annotations: 75,
        },
      ],
      dataset_summary: { train_annotations: 75, underrepresented: false, min_annotations_threshold: 50 },
      threshold: 0.8,
      device_metrics: {
        "Nokia 1830 PSS 32": {
          per_class: {
            "130SCX10$Nokia1830PSS32": { tp: 0, fp: 0, fn: 1, gt: 1 },
          },
        },
      },
      data_sources: {},
    };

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
