import { useState } from "react";
import { useSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Lightbulb, X, Send, Building2, BookOpen, Phone } from "lucide-react";

export function SuggestionWidget() {
  const { user } = useSession();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  
  const [libName, setLibName] = useState("");
  const [bookCount, setBookCount] = useState("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!libName.trim()) {
      toast.error("Please provide the library name");
      return;
    }

    setLoading(true);
    try {
      const fullNote = `[NEW LIBRARY ONBOARDING SUGGESTION]\nName: ${libName}\nBooks: ${bookCount}\nContact: ${contact}\n\nUser Note: ${note}`;
      
      const { error } = await supabase.from("book_suggestions").insert({
        title: `Onboarding: ${libName}`,
        author: "Library Onboarding",
        user_id: user?.id || "anonymous",
        note: fullNote,
        status: "pending"
      });

      if (error) throw error;

      toast.success("Thank you! Your library suggestion has been sent.");
      setLibName("");
      setBookCount("");
      setContact("");
      setNote("");
      setIsOpen(false);
    } catch (error: any) {
      toast.error(error.message || "Failed to send suggestion");
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-20 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-2xl transition-transform hover:scale-110 active:scale-95"
        title="Suggest a Library"
      >
        <Building2 className="h-6 w-6" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-20 right-6 z-50 w-[calc(100vw-3rem)] max-w-sm overflow-hidden rounded-3xl border border-border bg-card shadow-2xl animate-in fade-in zoom-in slide-in-from-bottom-4 duration-300">
      <div className="bg-gradient-to-br from-primary to-accent p-4 text-primary-foreground">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5" />
            <h3 className="font-bold">Add Your Library</h3>
          </div>
          <button onClick={() => setIsOpen(false)} className="rounded-lg p-1 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-xs text-primary-foreground/80">
          Want to bring your library to Bookary? Share details below.
        </p>
      </div>
      
      <form onSubmit={handleSubmit} className="p-4 space-y-3">
        <div className="space-y-1">
          <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Library Name</label>
          <div className="relative">
            <Building2 className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              required
              value={libName}
              onChange={(e) => setLibName(e.target.value)}
              placeholder="e.g. Town Public Library"
              className="w-full rounded-xl border border-border bg-background/50 py-2 pl-9 pr-4 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Approx. Books</label>
            <div className="relative">
              <BookOpen className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                value={bookCount}
                onChange={(e) => setBookCount(e.target.value)}
                placeholder="500+"
                className="w-full rounded-xl border border-border bg-background/50 py-2 pl-9 pr-4 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Contact No.</label>
            <div className="relative">
              <Phone className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="+91..."
                className="w-full rounded-xl border border-border bg-background/50 py-2 pl-9 pr-4 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Additional Notes</label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Tell us more about your library..."
            rows={2}
            className="w-full rounded-xl border border-border bg-background/50 px-4 py-2 text-sm outline-none focus:border-primary resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
        >
          {loading ? "Sending..." : (
            <>
              Send Suggestion <Send className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
