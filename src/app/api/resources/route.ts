import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { ResourceType } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

/** Detect resource type from URL */
function detectResourceType(url: string): ResourceType {
  if (/youtube\.com|youtu\.be|vimeo\.com/.test(url)) return "video";
  if (/\.pdf($|\?)/.test(url)) return "pdf_link";
  return "article";
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const cohortId = searchParams.get("cohortId");
  const cycleId = searchParams.get("cycleId");

  if (!cohortId || !cycleId) {
    return NextResponse.json({ error: "cohortId and cycleId required" }, { status: 400 });
  }

  // Fetch from view which includes vote_count and user_has_voted
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data, error } = await db
    .from("study_resources_with_votes")
    .select("*")
    .eq("cohort_id", cohortId)
    .eq("cycle_id", cycleId)
    .order("vote_count", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(data ?? []);
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { cohortId, cycleId, url, title } = await request.json() as {
    cohortId: string;
    cycleId: string;
    url: string;
    title: string;
  };

  if (!cohortId || !cycleId || !url || !title) {
    return NextResponse.json({ error: "cohortId, cycleId, url, title required" }, { status: 400 });
  }

  const resourceType = detectResourceType(url);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).from("study_resources").insert({
    cohort_id: cohortId,
    cycle_id: cycleId,
    submitted_by: user.id,
    url,
    title: title.trim(),
    resource_type: resourceType,
  }).select("id, url, title, resource_type, created_at, submitted_by").single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(data);
}
