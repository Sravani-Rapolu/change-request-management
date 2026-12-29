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

    const master1 = {
      pipeline_run_id: "pipeline-20260930-153020-f0413f23",
      selected_device: null,
      model_name: "master1",
      summary: {
        total_classes: 1,
        total_train_annotations: 210,
        imbalance_ratio: 1,
        underrepresented_class_count: 0,
        min_annotations_threshold: 50,
      },
      class_distribution: [
        { class_name: "Cisco ASR-920-24SZ-M", train_annotations: 210, underrepresented: false },
      ],
      underrepresented_classes: [],
      device_counts: [
        {
          device: "Cisco ASR-920-24SZ-M",
          train_images: 210,
          validation_images: 15,
          test_images: 2,
          total_images: 227,
          num_classes: 1,
          total_annotations: 227,
        },
      ],
      lowest_training_image_devices: [
        {
          device: "Cisco ASR-920-24SZ-M",
          train_images: 210,
          validation_images: 15,
          test_images: 2,
          total_images: 227,
          num_classes: 1,
          total_annotations: 227,
        },
      ],
      low_training_image_threshold: 100,
      dataset_insight: "Here are the main dataset quality issues for **master1** and what to do about them...",
      data_sources: {
        class_imbalance: "pipeline_state.class_imbalance_report",
        device_counts: "pipeline_state.dataset_stats",
        class_distribution: "pipeline_state.class_imbalance_report.class_distribution",
        underrepresented_classes: "pipeline_state.class_imbalance_report.underrepresented",
        dataset_insight: "pipeline_state.dataset_llm_insight",
      },
    };

    const master2 = {
      pipeline_run_id: "pipeline-20260930-160945-6afec24a",
      selected_device: null,
      model_name: "master2",
      summary: {
        total_classes: 5,
        total_train_annotations: 12519,
        imbalance_ratio: 77.4,
        underrepresented_class_count: 0,
        min_annotations_threshold: 50,
      },
      class_distribution: [
        { class_name: "4", train_annotations: 6969, underrepresented: false },
        { class_name: "CP", train_annotations: 2475, underrepresented: false },
        { class_name: "3", train_annotations: 1920, underrepresented: false },
        { class_name: "2", train_annotations: 1065, underrepresented: false },
        { class_name: "1", train_annotations: 90, underrepresented: false },
      ],
      underrepresented_classes: [],
      device_counts: [
        { device: "Adva R7 SH7 (1)", train_images: 165, validation_images: 15, test_images: 2, total_images: 182, num_classes: 5, total_annotations: 5332 },
        { device: "Cisco ASR-920-24SZ-M", train_images: 225, validation_images: 15, test_images: 2, total_images: 242, num_classes: 4, total_annotations: 8116 },
      ],
      lowest_training_image_devices: [
        { device: "Adva R7 SH7 (1)", train_images: 165, validation_images: 15, test_images: 2, total_images: 182, num_classes: 5, total_annotations: 5332 },
        { device: "Cisco ASR-920-24SZ-M", train_images: 225, validation_images: 15, test_images: 2, total_images: 242, num_classes: 4, total_annotations: 8116 },
      ],
      low_training_image_threshold: 100,
      dataset_insight: "Here are the main dataset issues for **master2** and the most relevant fixes...",
      data_sources: {},
    };

    const downstream = {
      pipeline_run_id: "pipeline-20261001-135825-ba2e2000",
      selected_device: device ?? "Nokia 1830 PSS 32",
      model_name: "downstream",
      summary: { total_classes: 18, total_train_annotations: 3480, imbalance_ratio: 36, underrepresented_class_count: 7, min_annotations_threshold: 50 },
      class_distribution: [
        { class_name: "PSS32-EC$Nokia1830PSS32", train_annotations: 540, underrepresented: false },
        { class_name: "PSS32-PFDC70$Nokia1830PSS32", train_annotations: 540, underrepresented: false },
        { class_name: "S13X100R$Nokia1830PSS32", train_annotations: 510, underrepresented: false },
        { class_name: "AM2****$Nokia1830PSS32", train_annotations: 345, underrepresented: false },
        { class_name: "S2AD200H$Nokia1830PSS32", train_annotations: 330, underrepresented: false },
        { class_name: "11DPM8$Nokia1830PSS32", train_annotations: 285, underrepresented: false },
        { class_name: "Nokia 1830 PSS 32", train_annotations: 270, underrepresented: false },
        { class_name: "WR8-88$Nokia1830PSS32", train_annotations: 165, underrepresented: false },
        { class_name: "WTOCM$Nokia1830PSS32", train_annotations: 135, underrepresented: false },
        { class_name: "MESH4$Nokia1830PSS32", train_annotations: 90, underrepresented: false },
        { class_name: "130SCX10$Nokia1830PSS32", train_annotations: 75, underrepresented: false },
        { class_name: "260SCX2$Nokia1830PSS32", train_annotations: 45, underrepresented: true },
        { class_name: "ES", train_annotations: 45, underrepresented: true },
        { class_name: "PSS32-USRPNL$Nokia1830PSS32", train_annotations: 45, underrepresented: true },
        { class_name: "IROADM$Nokia1830PSS32", train_annotations: 15, underrepresented: true },
        { class_name: "11QPA4$Nokia1830PSS32", train_annotations: 15, underrepresented: true },
        { class_name: "OPSB$Nokia1830PSS32", train_annotations: 15, underrepresented: true },
        { class_name: "IROADM9$Nokia1830PSS32", train_annotations: 15, underrepresented: true },
      ],
      underrepresented_classes: [
        "11QPA4$Nokia1830PSS32",
        "260SCX2$Nokia1830PSS32",
        "ES",
        "IROADM$Nokia1830PSS32",
        "IROADM9$Nokia1830PSS32",
        "OPSB$Nokia1830PSS32",
        "PSS32-USRPNL$Nokia1830PSS32",
      ],
      device_counts: [
        { device: "Nokia 1830 PSS 32", train_images: 270, validation_images: 20, test_images: 3, total_images: 293, num_classes: 18, total_annotations: 3736 },
      ],
      lowest_training_image_devices: [
        { device: "Nokia 1830 PSS 32", train_images: 270, validation_images: 20, test_images: 3, total_images: 293, num_classes: 18, total_annotations: 3736 },
      ],
      low_training_image_threshold: 100,
      dataset_insight: "Here are the main dataset issues for this YOLO downstream training set, with actions to fix them...",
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
