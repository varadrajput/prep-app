import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: resourceId } = await params;

  // Verify resource exists and user is in that cohort (RLS handles this,
  // but we need the cohort_id to check membership for the insert)
  const { data: resource } = await supabase
    .from("study_resources")
    .select("id, cohort_id")
    .eq("id", resourceId)
    .single();

  if (!resource) return NextResponse.json({ error: "Resource not found" }, { status: 404 });

  // Check if already voted
  const { data: existing } = await supabase
    .from("resource_votes")
    .select("id")
    .eq("resource_id", resourceId)
    .eq("user_id", user.id)
    .single();

  if (existing) {
    // Toggle off — remove the vote
    await supabase
      .from("resource_votes")
      .delete()
      .eq("resource_id", resourceId)
      .eq("user_id", user.id);

    return NextResponse.json({ voted: false });
  }

  // Toggle on — add the vote
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).from("resource_votes").insert({
    resource_id: resourceId,
    user_id: user.id,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ voted: true });
}
