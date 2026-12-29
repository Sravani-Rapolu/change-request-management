import { NextResponse } from "next/server";

import { modelComparisonMock } from "../../components/KPIIntelligence/tabs/modelComparison.mock";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const previousMockImages = modelComparisonMock.previousImages ?? [];
const currentMockImages = modelComparisonMock.currentImages ?? [];

function toMockImageObjects(images: string[], prefix: string) {
  return images
    .map((image, index) => {
      const match = image.match(/^data:(.+?);base64,(.+)$/u);
      if (!match) {
        return null;
      }

      const [, mediaType, imageBase64] = match;
      const extension = mediaType.split("/")[1] || "jpg";

      return {
        imagefilename: `${prefix}-${index + 1}.${extension}`,
        image_base64: imageBase64,
        media_type: mediaType,
      };
    })
    .filter((image): image is { imagefilename: string; image_base64: string; media_type: string } => image !== null);
}

const previousMockImageObjects = toMockImageObjects(previousMockImages, "previous-model");
const currentMockImageObjects = toMockImageObjects(currentMockImages, "current-model");

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const modelType = url.searchParams.get("model_type");
    const device = url.searchParams.get("device");

    if (!modelType) {
      return NextResponse.json({ error: "model_type is required" }, { status: 400 });
    }

    const master1 = {
      status: "compared",
      selected_device: null,
      devices: ["Cisco ASR-920-24SZ-M"],
      available_run_count: 2,
      required_runs: 2,
      previous_run: {
        pipeline_run_id: "pipeline-20260930-114654-007ad7cb",
        model_name: "master1",
        uploaded_at: "2026-09-30T09:36:06.117697+00:00",
        generated_at: "2026-09-30T06:26:02.427101Z",
        job_run_id: "eager_card_c0c9tvgccq",
        images: previousMockImageObjects,
      },
      current_run: {
        pipeline_run_id: "pipeline-20260930-153020-f0413f23",
        model_name: "master1",
        uploaded_at: "2026-09-30T16:45:39.752827+00:00",
        generated_at: "2026-09-30T10:10:21.620376Z",
        job_run_id: "sad_jackal_cdf8ww2g9l",
        images: currentMockImageObjects,
      },
      overall: {
        previous: { f1: 1, precision: 1, recall: 1, tp: 2, fp: 0, fn: 0, gt: 2, pred: 2, test_images: 2 },
        current: { f1: 0.667, precision: 1, recall: 0.5, tp: 1, fp: 0, fn: 1, gt: 2, pred: 1, test_images: 2 },
        delta: { f1: -0.333, precision: 0, recall: -0.5, tp: -1, fp: 0, fn: 1, gt: 0, pred: -1, test_images: 0 },
      },
      device_comparisons: [
        {
          device: "Cisco ASR-920-24SZ-M",
          status: "both_runs",
          previous: { f1: 0, precision: 0, recall: 0, tp: 0, fp: 0, fn: 2, gt: 2, pred: 0, test_images: 2 },
          current: { f1: 0, precision: 0, recall: 0, tp: 0, fp: 0, fn: 2, gt: 2, pred: 0, test_images: 2 },
          delta: { f1: 0, precision: 0, recall: 0, tp: 0, fp: 0, fn: 0, gt: 0, pred: 0, test_images: 0 },
        },
      ],
      data_sources: {},
    };

    const master2 = {
      status: "compared",
      selected_device: null,
      devices: ["Adva R7 SH7 (1)", "Cisco ASR-920-24SZ-M"],
      available_run_count: 2,
      required_runs: 2,
      previous_run: {
        pipeline_run_id: "pipeline-20260930-144924-e1543404",
        model_name: "master2",
        uploaded_at: "2026-09-30T16:53:36.240071+00:00",
        generated_at: "2026-09-30T09:29:55.245574Z",
        job_run_id: "crimson_skin_z984d3lm29",
        images: previousMockImageObjects,
      },
      current_run: {
        pipeline_run_id: "pipeline-20260930-160945-6afec24a",
        model_name: "master2",
        uploaded_at: "2026-09-30T17:01:44.320764+00:00",
        generated_at: "2026-09-30T10:49:47.641347Z",
        job_run_id: "affable_tail_6xk663ks6y",
        images: currentMockImageObjects,
      },
      overall: {
        previous: { f1: 0.89, precision: 0.843, recall: 0.942, tp: 129, fp: 24, fn: 8, gt: 137, pred: 153, test_images: 4 },
        current: { f1: 0.972, precision: 0.981, recall: 0.963, tp: 105, fp: 2, fn: 4, gt: 109, pred: 107, test_images: 4 },
        delta: { f1: 0.082, precision: 0.138, recall: 0.021, tp: -24, fp: -22, fn: -4, gt: -28, pred: -46, test_images: 0 },
      },
      device_comparisons: [
        { device: "Adva R7 SH7 (1)", status: "new_in_current", previous: null, current: { f1: 1, precision: 1, recall: 1, tp: 43, fp: 0, fn: 0, gt: 43, pred: 43, test_images: 2 }, delta: {} },
        { device: "Cisco ASR-920-24SZ-M", status: "new_in_current", previous: null, current: { f1: 0.954, precision: 0.969, recall: 0.939, tp: 62, fp: 2, fn: 4, gt: 66, pred: 64, test_images: 2 }, delta: {} },
      ],
      data_sources: {},
    };

    const downstream = {
      status: "compared",
      selected_device: device ?? null,
      devices: [device ?? "Nokia 1830 PSS 32"],
      available_run_count: 1,
      required_runs: 2,
      previous_run: null,
      current_run: {
        pipeline_run_id: "pipeline-20261001-120000-abc123",
        model_name: "downstream",
        uploaded_at: new Date().toISOString(),
        generated_at: new Date().toISOString(),
        job_run_id: "downstream_job_1",
        images: currentMockImageObjects,
      },
      overall: {
        previous: null,
        current: { f1: 0.85, precision: 0.88, recall: 0.83, tp: 85, fp: 12, fn: 15, gt: 100, pred: 97, test_images: 10 },
        delta: {},
      },
      device_comparisons: [],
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
