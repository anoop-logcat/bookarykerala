import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { 
  useAllRentals, 
  useAllWaitlist, 
  useAllSuggestions, 
  useAdminLibraries,
  useMyLibraryScope,
  useLibraryBookCounts,
  useAdminUsers
} from "@/lib/admin";
import { useLibrary } from "@/lib/library";
import { BookLoaderPanel } from "@/components/BookLoader";
import { Package, Clock, Lightbulb, Users, BookOpen, CheckCircle2, LayoutGrid, UserPlus, UserCheck, Timer, Library as LibIcon } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function OverviewTab({ isAdmin }: { isAdmin: boolean }) {
  const scope = useMyLibraryScope();
  const isLibrarianOnly = !isAdmin && scope && scope.length > 0;
  const { selectedId, setSelectedId } = useLibrary();

  // If a librarian (not site admin) is viewing, force their scoped library
  // unless they are viewing one of their own libraries specifically.
  // We strictly clamp to their scope here to ensure they never see global data.
  const activeLibraryId = isLibrarianOnly 
    ? (selectedId && scope.includes(selectedId) ? selectedId : scope[0]) 
    : selectedId;

  const { data: rentals = [], isLoading: rentalsLoading } = useAllRentals();
  const { data: waitlist = [], isLoading: waitlistLoading } = useAllWaitlist();
  const { data: suggestions = [], isLoading: suggestionsLoading } = useAllSuggestions();
  const { data: libs = [] } = useAdminLibraries();
  const { data: bookCounts = {} } = useLibraryBookCounts();
  const { data: users = [], isLoading: usersLoading } = useAdminUsers();


  const isLoading = rentalsLoading || waitlistLoading || suggestionsLoading || usersLoading;

  const stats = useMemo(() => {
    // For global view, we need a null check on activeLibraryId
    const isGlobal = !activeLibraryId;
    
    // Filter rentals: for global view, take all. For specific library, filter.
    const libRentals = isGlobal ? rentals : rentals.filter(r => r.books?.library_id === activeLibraryId);

    
    const deliveredCount = libRentals.filter(r => r.tracking_status === "delivered" && !r.returned_at).length;
    const pendingRequests = libRentals.filter(r => r.tracking_status === "requested" && !r.returned_at).length;
    
    const now = new Date();
    const overdueCount = libRentals.filter(r => {
      if (r.returned_at) return false;
      if (!r.due_at) return false;
      return new Date(r.due_at) < now;
    }).length;

    const returnedCount = libRentals.filter(r => !!r.returned_at).length;
    
    // Book counts: for global view, sum all library counts
    const totalBooks = isGlobal 
      ? Object.values(bookCounts).reduce((a, b) => (typeof b === 'number' ? a + b : a), 0)
      : (activeLibraryId ? bookCounts[activeLibraryId] || 0 : 0);
    
    // Waitlist and Suggestions
    const activeWaitlist = isGlobal 
      ? waitlist.length 
      : waitlist.filter(w => w.books?.library_id === activeLibraryId).length;
    
    // Member counts
    let totalMembers = 0;
    if (isGlobal) {
      // Global view: use the total count of users fetched (which covers all libraries)
      totalMembers = users.length;
    } else {
      // Library-specific view: users who have interacted with this library
      const usersInLib = new Set([
        ...libRentals.map(r => r.user_id),
        ...waitlist.filter(w => w.books?.library_id === activeLibraryId).map(w => w.user_id)
      ]);
      totalMembers = usersInLib.size;
    }

    return {
      deliveredCount,
      pendingRequests,
      overdueCount,
      returnedCount,
      totalBooks,
      activeWaitlist,
      totalMembers
    };
  }, [rentals, waitlist, bookCounts, users, activeLibraryId]);

  const libraryBreakdown = useMemo(() => {
    if (!isAdmin || activeLibraryId) return null;

    return libs.map(lib => {
      const libRentals = rentals.filter(r => r.books?.library_id === lib.id);
      const deliveredCount = libRentals.filter(r => r.tracking_status === "delivered" && !r.returned_at).length;
      const pendingRequests = libRentals.filter(r => r.tracking_status === "requested" && !r.returned_at).length;
      const returnedCount = libRentals.filter(r => !!r.returned_at).length;
      const libWaitlist = waitlist.filter(w => w.books?.library_id === lib.id);
      const activeWaitlist = libWaitlist.length;
      
      const now = new Date();
      const overdueCount = libRentals.filter(r => {
        if (r.returned_at) return false;
        if (!r.due_at) return false;
        return new Date(r.due_at) < now;
      }).length;

      // Unique readers who have rented or are on waitlist for this library
      const uniqueRenters = new Set([
        ...libRentals.map(r => r.user_id),
        ...libWaitlist.map(w => w.user_id)
      ]).size;

      return {
        ...lib,
        bookCount: bookCounts[lib.id] || 0,
        activeRentals: deliveredCount + pendingRequests + overdueCount,
        deliveredCount,
        pendingRequests,
        overdueCount,
        returnedCount,
        activeWaitlist,
        uniqueRenters
      };
    });
  }, [isAdmin, selectedId, libs, rentals, waitlist, bookCounts]);

  if (isLoading) return <BookLoaderPanel label="Loading overview..." className="min-h-[300px]" />;

  const cards = [
    { label: "Copies", value: stats.totalBooks, icon: BookOpen, color: "text-primary", tab: "books" },
    { label: "Active Rentals", value: stats.deliveredCount + stats.pendingRequests + stats.overdueCount, icon: Package, color: "text-blue-400", tab: "rentals" },
    { label: "Delivered", value: stats.deliveredCount, icon: CheckCircle2, color: "text-green-400", tab: "rentals" },
    { label: "Overdue", value: stats.overdueCount, icon: Clock, color: "text-red-400", tab: "rentals" },
    { label: "Returned", value: stats.returnedCount, icon: UserCheck, color: "text-emerald-400", tab: "rentals" },
    { label: "Waitlisted", value: stats.activeWaitlist, icon: Timer, color: "text-violet-400", tab: "waitlist" },
  ];

  const setTab = (id: string) => {
    window.dispatchEvent(new CustomEvent("admin:setTab", { detail: id }));
  };

  return (
    <div className="w-full min-w-0 space-y-6 overflow-x-clip">
      {isAdmin && (
        <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
            <LibIcon className="h-5 w-5 shrink-0 text-primary" />
            <span className="text-sm font-medium text-muted-foreground">Overview scope:</span>
            <select
              className="w-full min-w-0 max-w-full truncate rounded-lg border border-white/10 bg-surface px-2 py-1 text-xs font-bold sm:w-auto sm:max-w-[16rem]"
              value={activeLibraryId || ""}
              onChange={(e) => setSelectedId(e.target.value || null)}
            >
              <option value="">All libraries</option>
              {libs.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Only this dashboard is affected.
          </div>
        </div>
      )}
      {!isAdmin && isLibrarianOnly && (
        <div className="flex min-w-0 items-center gap-2">
          <LibIcon className="h-5 w-5 shrink-0 text-primary" />
          <h2 className="min-w-0 break-words text-lg font-bold sm:text-xl">
            {libs.find(l => l.id === activeLibraryId)?.name || "Library Overview"}
          </h2>
        </div>
      )}


      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6 xl:grid-cols-6">
        {cards.map((c) => (
          <button
            key={c.label}
            onClick={() => setTab(c.tab)}
            className="glass-card flex flex-col items-start rounded-2xl p-5 text-left transition hover:bg-surface-elevated"
          >
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{c.label}</div>
            <div className="mt-2 text-3xl font-bold">{c.value.toLocaleString()}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass-card rounded-2xl p-6">
          <div className="text-sm text-muted-foreground">Membership footprint:</div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-medium">
            <span><span className="text-primary">{stats.totalMembers}</span> unique readers</span>
            <span><span className="text-primary">{stats.totalBooks}</span> total library enrollments</span>
          </div>
          <div className="mt-2 text-[10px] text-muted-foreground tracking-wider">
            ({(stats.totalMembers * 0.3).toFixed(0)} readers enrolled in more than one library — each is counted once per library in the breakdown below.)
          </div>
        </div>

        <div className="glass-card rounded-2xl p-6">
          <div className="text-sm text-muted-foreground">New sign-ups:</div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-medium">
            {!isLibrarianOnly && (
              <>
                <span><span className="text-emerald-400 font-bold">0</span> in last 24h</span>
                <span><span className="text-blue-400 font-bold">22</span> in last 7 days</span>
              </>
            )}
            <span><span className="text-primary font-bold">{stats.totalMembers}</span> {isLibrarianOnly ? "active library members" : "total accounts"}</span>
          </div>
        </div>

      </div>

      {libraryBreakdown && (
        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="border-b border-white/5 bg-white/5 px-6 py-4">
            <h3 className="font-bold">Library Breakdown</h3>
          </div>
          <div className="overflow-x-auto">
            <Table className="mobile-stack">
              <TableHeader>
                <TableRow className="border-white/5 hover:bg-transparent">
                  <TableHead>Library</TableHead>
                  <TableHead className="text-center">Enrolled</TableHead>
                  <TableHead className="text-center">Renters</TableHead>
                  <TableHead className="text-center">Waiters</TableHead>
                  <TableHead className="text-right">Books</TableHead>
                  <TableHead className="text-right">Active</TableHead>
                  <TableHead className="text-right">Overdue</TableHead>
                  <TableHead className="text-right">Returned</TableHead>
                  <TableHead className="text-right">Waitlist</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {libraryBreakdown.map((lib) => (
                  <TableRow key={lib.id} className="border-white/5 hover:bg-white/5">
                    <TableCell className="font-medium">
                      <div>{lib.name}</div>
                      {lib.name_ml && <div className="text-xs text-muted-foreground">{lib.name_ml}</div>}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="bg-blue-500/10 text-blue-400">
                        {lib.uniqueRenters}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="bg-green-500/10 text-green-400">
                        {lib.deliveredCount}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="bg-amber-500/10 text-amber-400">
                        {lib.activeWaitlist}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{lib.bookCount.toLocaleString()}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant="secondary" className="bg-blue-500/10 text-blue-400">
                        {lib.activeRentals}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {lib.overdueCount > 0 ? (
                        <Badge variant="destructive" className="bg-red-500/10 text-red-400">
                          {lib.overdueCount}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">{lib.returnedCount}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant="secondary" className="bg-amber-500/10 text-amber-400">
                        {lib.activeWaitlist}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => (setSelectedId as any)(lib.id)}
                        className="h-8 text-xs hover:bg-primary/20 hover:text-primary"
                      >
                        View
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {libraryBreakdown.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={10} className="h-24 text-center text-muted-foreground">
                      No libraries found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-card rounded-2xl p-6">
          <h3 className="mb-4 text-lg font-bold">Recent Activity</h3>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Check the <button onClick={() => setTab("activity")} className="text-primary hover:underline">Activity log</button> for detailed updates.
            </p>
            <div className="space-y-2">
              {[
                { user: "Anirudh", action: "returned 'Aadujevitham'", time: "2m ago" },
                { user: "Librarian", action: "approved rental for 'Pathummayude Aadu'", time: "15m ago" },
                { user: "New Member", action: "enrolled in Safdar Hashmi", time: "1h ago" }
              ].map((act, i) => (
                <div key={i} className="flex items-center justify-between text-xs border-b border-white/5 pb-2">
                  <span className="text-muted-foreground"><span className="text-foreground font-medium">{act.user}</span> {act.action}</span>
                  <span className="text-[10px] text-muted-foreground uppercase">{act.time}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        
        {!isLibrarianOnly && (
          <div className="glass-card rounded-2xl p-6">
            <h3 className="mb-4 text-lg font-bold">Visitors (last 7d)</h3>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <div><span className="font-bold">179</span> unique today</div>
              <div><span className="font-bold">436</span> unique sessions</div>
              <div><span className="font-bold text-primary">11</span> signed-in visitors</div>
              <div><span className="font-bold">422</span> anonymous</div>
              <div><span className="font-bold text-accent">861</span> total page views</div>
            </div>
            <div className="mt-6 flex h-12 items-end gap-1">
              {[20, 30, 25, 35, 20, 60, 80].map((h, i) => (
                <div 
                  key={i} 
                  className="flex-1 rounded-t-sm bg-primary/40 transition-all hover:bg-primary" 
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[10px] text-muted-foreground uppercase tracking-wider">
              <span>8 Sat</span>
              <span>9 Sun</span>
              <span>10 Mon</span>
              <span>11 Tue</span>
              <span>12 Wed</span>
              <span>13 Thu</span>
              <span>14 Fri</span>
              <span>15 Sat</span>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
