import { BookLoaderPanel } from "@/components/BookLoader";
import { SafeImage } from "@/components/SafeImage";
import { resolveImageUrl, storageImagePath } from "@/lib/image-url";
import { formatDMY } from "@/lib/utils";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { safeJsonLd } from "@/lib/json-ld";
import { isValidLibrarySlug } from "@/lib/library-slug";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Heart, MessageCircle, Image as ImageIcon, Upload, Pencil, Trash2, X, Check } from "lucide-react";
import { toast } from "sonner";
import { AdSlot, AD_SLOTS } from "@/components/AdSlot";

export const Route = createFileRoute("/libraries/$slug")({
  ssr: true,
  beforeLoad: ({ params }) => {
    if (!isValidLibrarySlug(params.slug)) throw notFound();
  },
  head: ({ params }) => {
    if (!isValidLibrarySlug(params.slug)) {
      return {
        meta: [
          { title: "Library not found · Bookary" },
          { name: "description", content: "This library link is invalid. Browse Bookary to find your local library." },
          { property: "og:title", content: "Library not found · Bookary" },
          { property: "og:description", content: "This library link is invalid. Browse Bookary to find your local library." },
          { property: "og:type", content: "website" },
          { name: "twitter:card", content: "summary" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const name = params.slug.split("-").map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(" ");
    return {
      meta: [
        { title: `${name} Library Profile · Bookary` },
        { name: "description", content: `View activity, photos, and updates from ${name}. Connect with your local reading community.` },
        { property: "og:title", content: `${name} Library Profile · Bookary` },
        { property: "og:description", content: `View activity, photos, and updates from ${name}. Connect with your local reading community.` },
        { property: "og:type", content: "profile" },
        { property: "og:url", content: `https://bookary.in/libraries/${params.slug}` },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `${name} Library Profile · Bookary` },
        { name: "twitter:description", content: `View activity, photos, and updates from ${name}.` },
      ],
      links: [
        { rel: "canonical", href: `https://bookary.in/libraries/${params.slug}` },
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: safeJsonLd({
            "@context": "https://schema.org",
            "@type": "Library",
            name,
            url: `https://bookary.in/libraries/${params.slug}`,
            areaServed: "Kerala, India",
            parentOrganization: { "@type": "Organization", name: "Bookary" },
          }),
        },
      ],
    };
  },
  component: LibraryProfile,
});

type Lib = { id: string; name: string; name_ml: string | null; location: string | null; slug: string; logo_url?: string | null; registration_number?: string | null };
type Post = { id: string; title: string | null; body: string | null; image_url: string | null; created_at: string; author_id: string; library_id: string };
type Comment = { id: string; post_id: string; user_id: string; body: string; created_at: string };
type Profile = { bookCount?: number | null; library: Lib | null; posts: Post[]; likes: Record<string, string[]>; comments: Record<string, Comment[]>; names: Record<string, string>; images: Record<string, string> };

const EMPTY: Profile = { library: null, posts: [], likes: {}, comments: {}, names: {}, images: {} };

/**
 * One batched read for the whole profile page: library + posts, then likes,
 * comments, commenter names and signed image URLs fetched in parallel instead
 * of one round-trip per post. Result is cached offline (see query-persist).
 */
async function fetchLibraryProfile(slug: string): Promise<Profile> {
  const { data: lib, error } = await supabase.from("libraries").select("*").eq("slug", slug).maybeSingle();
  if (error) throw error;
  if (!lib) return EMPTY;

  const [{ data: postRows }, { count: bookCount }] = await Promise.all([supabase
    .from("library_posts")
    .select("*")
    .eq("library_id", lib.id)
    .order("created_at", { ascending: false }),
    supabase.from("books").select("id", { count: "exact", head: true }).eq("library_id", lib.id),
  ]);
  const posts = (postRows ?? []) as Post[];
  const postIds = posts.map((p) => p.id);
  if (!postIds.length) return { ...EMPTY, library: lib as Lib, bookCount };

  const [likeRes, commentRes] = await Promise.all([
    supabase.from("library_post_likes").select("post_id,user_id").in("post_id", postIds),
    supabase.from("library_post_comments").select("*").in("post_id", postIds).order("created_at"),
  ]);

  const likes: Record<string, string[]> = {};
  (likeRes.data ?? []).forEach((l: any) => { (likes[l.post_id] ??= []).push(l.user_id); });

  const comments: Record<string, Comment[]> = {};
  (commentRes.data ?? []).forEach((c: any) => { (comments[c.post_id] ??= []).push(c as Comment); });

  const commenterIds = [...new Set((commentRes.data ?? []).map((c: any) => c.user_id))];
  
  const storagePosts = posts.flatMap((post) => {
    const path = storageImagePath(post.image_url, "library-posts");
    return path && post.image_url ? [{ original: post.image_url, path }] : [];
  });
  const [profileRes, signedRes] = await Promise.all([
    commenterIds.length
      ? supabase.from("profiles").select("id,display_name").in("id", commenterIds)
      : Promise.resolve({ data: [] as any[] }),
    storagePosts.length
      ? supabase.storage.from("library-posts").createSignedUrls(storagePosts.map(p => p.path), 60 * 60)
      : Promise.resolve({ data: [] as any[] }),
  ]);
  const names: Record<string, string> = {};
  (profileRes.data ?? []).forEach((p: any) => { names[p.id] = p.display_name ?? "Reader"; });
  const images: Record<string, string> = {};
  (signedRes.data ?? []).forEach((signed: any, index: number) => {
    const post = storagePosts[index];
    if (post && signed?.signedUrl) images[post.original] = signed.signedUrl;
  });
  posts.forEach(post => {
    if (!post.image_url || images[post.image_url]) return;
    const resolved = resolveImageUrl(post.image_url, "library-posts");
    if (resolved) images[post.image_url] = resolved;
  });

  return { library: lib as Lib, bookCount, posts, likes, comments, names, images };
}

function LibraryProfile() {
  const { slug } = Route.useParams();
  const qc = useQueryClient();
  const { user } = useSession();

  const { data = EMPTY, isLoading } = useQuery({
    queryKey: ["library-profile", slug],
    queryFn: () => fetchLibraryProfile(slug),
    staleTime: 60_000,
    gcTime: 60 * 60_000,
    refetchOnMount: "always",
  });
  const lib = data.library;
  const posts = data.posts;
  const refresh = () => qc.invalidateQueries({ queryKey: ["library-profile", slug] });

  const { data: canPost } = useQuery({
    queryKey: ["can-post-library", user?.id, lib?.id],
    enabled: !!user?.id && !!lib?.id,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data: roles } = await supabase.from("user_roles").select("role, library_id").eq("user_id", user!.id);
      if (!roles) return false;
      // Admins can post everywhere; librarians only for libraries they staff (library_id match or a legacy global row).
      return roles.some((r: any) => r.role === "admin" || (r.role === "librarian" && (r.library_id === null || r.library_id === lib!.id)));
    },
  });

  return (
    <AppLayout>
      <Link to="/home" className="mb-4 inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Home
      </Link>
      <div className="glass-card mb-6 flex items-start gap-4 rounded-3xl p-4 sm:p-6">
        {lib?.logo_url && (
          <SafeImage src={lib.logo_url} alt={`${lib.name} logo`} className="h-14 w-14 shrink-0 rounded-2xl bg-surface object-contain p-1 sm:h-20 sm:w-20" fallback={null} />
        )}
        <div className="min-w-0 flex-1">
          <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground sm:text-xs">Library</div>
          <h1 className="break-words text-xl font-bold sm:text-3xl">{lib?.name ?? (isLoading ? "Loading library…" : "Library not found")}</h1>
          {lib?.name_ml && <p className="font-mal mt-1 break-words text-base text-accent sm:text-xl">{lib.name_ml}</p>}
          {lib?.location && <p className="mt-2 break-words text-xs text-muted-foreground sm:text-sm">{lib.location}</p>}
          {lib && (
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
              {typeof data.bookCount === "number" && <span className="rounded-full bg-surface/60 px-3 py-1">{data.bookCount.toLocaleString()} books</span>}
              <span className="rounded-full bg-surface/60 px-3 py-1">{posts.length} activity posts</span>
              {lib.registration_number && <span className="rounded-full bg-surface/60 px-3 py-1">Reg. No. {lib.registration_number}</span>}
            </div>
          )}
        </div>
      </div>

      {canPost && lib && <NewPostForm libraryId={lib.id} onCreated={refresh} />}

      <div className="mt-6 space-y-4">
        {isLoading && !posts.length && (
          <>
            <BookLoaderPanel label="Loading activity…" className="min-h-[10rem]" />
          </>
        )}
        {!isLoading && posts.length === 0 && <p className="text-sm text-muted-foreground">No activity posts yet.</p>}
        {posts.map((p, pi) => (
          <Fragment key={p.id}>
          <PostCard
            post={p}
            userId={user?.id ?? null}
            canManage={!!canPost || user?.id === p.author_id}
            likes={data.likes[p.id] ?? []}
            comments={data.comments[p.id] ?? []}
            names={data.names}
            imageUrl={p.image_url ? data.images[p.image_url] : undefined}
            onChanged={refresh}
          />
          {pi > 0 && (pi + 1) % 4 === 0 && pi < posts.length - 1 && (
            <AdSlot
              slot={AD_SLOTS.profileInFeed.slot}
      slotKey={AD_SLOTS.profileInFeed.key}
              format="fluid"
              layoutKey={AD_SLOTS.profileInFeed.layoutKey}
              className="overflow-hidden rounded-lg border border-border/60 bg-card/40"
            />
          )}
          </Fragment>
        ))}
      </div>
    </AppLayout>
  );
}

function NewPostForm({ libraryId, onCreated }: { libraryId: string; onCreated: () => void }) {
  const { user } = useSession();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!user) return;
    if (!body.trim() && !title.trim() && !photo) return;
    setBusy(true);
    let finalImageUrl = imageUrl.trim() || null;
    if (photo) {
      const safeName = photo.name.toLowerCase().replace(/[^a-z0-9.\-_]+/g, "-");
      const path = `${libraryId}/${Date.now()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from("library-posts").upload(path, photo, { upsert: false, contentType: photo.type || "image/jpeg" });
      if (uploadError) { setBusy(false); toast.error(uploadError.message); return; }
      finalImageUrl = `library-posts/${path}`;
    }
    const { error } = await supabase.from("library_posts").insert({
      library_id: libraryId,
      author_id: user.id,
      title: title.trim() || null,
      body: body.trim() || null,
      image_url: finalImageUrl,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setTitle(""); setBody(""); setImageUrl(""); setPhoto(null);
    toast.success("Posted");
    onCreated();
  };

  return (
    <div className="glass-card rounded-2xl p-4 space-y-3">
      <p className="text-sm font-semibold">Post an activity</p>
      <Input placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
      <Textarea placeholder="What happened at the library?" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
      <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border bg-surface/30 px-3 py-3 text-sm hover:bg-surface/50">
        <Upload className="h-4 w-4 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{photo ? photo.name : "Upload activity photo"}</span>
        <input type="file" accept="image/*" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
      </label>
      <div className="flex items-center gap-2">
        <ImageIcon className="h-4 w-4 text-muted-foreground" />
        <Input placeholder="Or paste image URL (optional)" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
      </div>
      <Button onClick={submit} disabled={busy}>{busy ? "Posting…" : "Post"}</Button>
    </div>
  );
}

/** Shows the Bookary book animation until the activity photo has finished loading. */
function PostImage({ src, alt }: { src: string; alt: string; post: Post }) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const loading = loadedSrc !== src && failedSrc !== src;
  return (
    <>
      {loading && (
        <div className="absolute inset-0 grid place-items-center">
          <BookLoaderPanel label="Loading photo…" className="!min-h-0 !border-0 !bg-transparent" />
        </div>
      )}
      <SafeImage src={src} bucket="library-posts" alt={alt}
        className={`block h-auto max-h-[70vh] w-auto max-w-full object-contain transition-opacity duration-300 ${loading ? "opacity-0" : "opacity-100"}`}
        loading="lazy" decoding="async"
        ref={(img: HTMLImageElement | null) => { if (img?.complete && img.naturalWidth > 0 && loadedSrc !== src) setLoadedSrc(src); }}
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
        fallback={<ImageIcon className="mx-auto h-12 w-12 text-muted-foreground" />} />
    </>
  );
}

function PostCard({
  post, userId, canManage, likes, comments, names, imageUrl, onChanged,
}: {
  post: Post;
  userId: string | null;
  canManage: boolean;
  likes: string[];
  comments: Comment[];
  names: Record<string, string>;
  imageUrl?: string;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [eTitle, setETitle] = useState(post.title ?? "");
  const [eBody, setEBody] = useState(post.body ?? "");

  const liked = !!userId && likes.includes(userId);
  const toggleLike = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Sign in to like");
      if (liked) await supabase.from("library_post_likes").delete().eq("post_id", post.id).eq("user_id", userId);
      else await supabase.from("library_post_likes").insert({ post_id: post.id, user_id: userId });
    },
    onSuccess: onChanged,
    onError: (e: any) => toast.error(e.message),
  });

  const saveEdit = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("library_posts")
        .update({ title: eTitle.trim() || null, body: eBody.trim() || null })
        .eq("id", post.id);
      if (error) throw error;
    },
    onSuccess: () => { setEditing(false); onChanged(); toast.success("Post updated"); },
    onError: (e: any) => toast.error(e.message),
  });

  const removePost = useMutation({
    mutationFn: async () => {
      if (post.image_url?.startsWith("library-posts/")) {
        const path = post.image_url.replace(/^library-posts\//, "");
        await supabase.storage.from("library-posts").remove([path]);
      }
      const { error } = await supabase.from("library_posts").delete().eq("id", post.id);
      if (error) throw error;
    },
    onSuccess: () => { onChanged(); toast.success("Post deleted"); },
    onError: (e: any) => toast.error(e.message),
  });

  const [comment, setComment] = useState("");
  const addComment = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Sign in to comment");
      if (!comment.trim()) return;
      const { error } = await supabase.from("library_post_comments").insert({ post_id: post.id, user_id: userId, body: comment.trim() });
      if (error) throw error;
    },
    onSuccess: () => { setComment(""); onChanged(); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="glass-card rounded-2xl p-5">
      {editing ? (
        <div className="mb-3 space-y-2">
          <Input value={eTitle} onChange={(e) => setETitle(e.target.value)} placeholder="Title" />
          <Textarea value={eBody} onChange={(e) => setEBody(e.target.value)} rows={3} placeholder="Body" />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => saveEdit.mutate()} disabled={saveEdit.isPending}>
              <Check className="mr-1 h-4 w-4" /> Save
            </Button>
            <Button size="sm" variant="outline" onClick={() => { setEditing(false); setETitle(post.title ?? ""); setEBody(post.body ?? ""); }}>
              <X className="mr-1 h-4 w-4" /> Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          {post.title && <h3 className="font-manjari mb-2 text-lg font-semibold">{post.title}</h3>}
          {imageUrl && (
            <div className="relative mb-3 flex min-h-[200px] max-h-[70vh] w-full items-center justify-center overflow-hidden rounded-xl bg-surface/40">
              <PostImage
                src={imageUrl}
                alt={post.title ?? "Library activity"}
                post={post}
              />
            </div>
          )}
          {post.body && <p className="font-manjari whitespace-pre-wrap text-sm text-muted-foreground">{post.body}</p>}
        </>
      )}
      <div className="mt-3 flex items-center gap-3 text-sm">
        <button onClick={() => toggleLike.mutate()} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${liked ? "bg-rose-500/15 text-rose-400" : "bg-surface text-muted-foreground hover:text-foreground"}`}>
          <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} /> {likes.length}
        </button>
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <MessageCircle className="h-4 w-4" /> {comments.length}
        </span>
        <span className="ml-auto text-xs text-muted-foreground">{formatDMY(post.created_at)}</span>
        {canManage && !editing && (
          <>
            <button onClick={() => setEditing(true)} className="rounded-full bg-surface p-1.5 text-muted-foreground hover:text-foreground" aria-label="Edit">
              <Pencil className="h-4 w-4" />
            </button>
            <button
              onClick={() => { if (confirm("Delete this post?")) removePost.mutate(); }}
              className="rounded-full bg-surface p-1.5 text-rose-400 hover:bg-rose-500/15"
              aria-label="Delete"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      <div className="mt-4 space-y-2 border-t border-border/40 pt-3">
        {comments.map((c) => (
          <div key={c.id} className="rounded-lg bg-surface/50 px-3 py-2 text-sm">
            <div className="text-xs text-muted-foreground">{names[c.user_id] ?? "Reader"} · {formatDMY(c.created_at)}</div>
            <div>{c.body}</div>
          </div>
        ))}
        {userId && (
          <div className="flex gap-2">
            <Input placeholder="Write a comment…" value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addComment.mutate(); }} />
            <Button size="sm" onClick={() => addComment.mutate()} disabled={!comment.trim()}>Send</Button>
          </div>
        )}
      </div>
    </div>
  );
}
