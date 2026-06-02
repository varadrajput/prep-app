import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function LandingPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <div className="max-w-xl space-y-6">
        <Badge variant="outline" className="text-xs">
          CAT Prep · Cohort-based · ₹399/month
        </Badge>

        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Study with a group that holds you accountable
        </h1>

        <p className="text-muted-foreground text-lg">
          Get matched with 4–6 peers at your level. Clear the weekly 70% quiz
          together. Build the streak that carries you to 99%ile.
        </p>

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button size="lg" render={<Link href="/signup" />}>
            Join this week&apos;s cohort
          </Button>
          <Button variant="outline" size="lg" render={<Link href="/login" />}>
            Sign in
          </Button>
        </div>

        <ul className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
          <li>✓ Matched by level + schedule</li>
          <li>✓ Live cooperative quiz gate</li>
          <li>✓ Momentum Score ladder</li>
        </ul>
      </div>
    </main>
  );
}
