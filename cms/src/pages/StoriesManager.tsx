import { fitForUpload } from "../services/fitForUpload";
import { useState, useEffect } from "react";
import { api } from "../services/api";
import {
  Sparkles,
  Plus,
  Trash2,
  Edit2,
  Search,
  RefreshCw,
  Loader2,
  X,
  Save,
  UploadCloud,
  MapPin,
  Tag,
  Play,
  User,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { Can } from "../components/common/Allowed";

/** Must match the categories on the public Success Stories page (client mediaContent). */
const STORY_CATEGORIES = [
  "Education",
  "Healthcare",
  "Critical Patients",
  "Livelihood",
  "Women Empowerment",
  "Agriculture",
  "Environment",
  "Community Development",
];

const getCategoryColors = (cat: string) => {
  switch (cat?.toLowerCase()) {
    case "education":
      return { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", gradient: ["#059669", "#10b981"] };
    case "women empowerment":
      return { bg: "bg-pink-50", text: "text-pink-700", border: "border-pink-200", gradient: ["#db2777", "#f43f5e"] };
    case "livelihood":
      return { bg: "bg-amber-50", text: "text-amber-800", border: "border-amber-200", gradient: ["#d97706", "#f59e0b"] };
    case "healthcare":
      return { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-200", gradient: ["#2563eb", "#3b82f6"] };
    case "critical patients":
      return { bg: "bg-rose-50", text: "text-rose-700", border: "border-rose-200", gradient: ["#be123c", "#e11d48"] };
    case "agriculture":
      return { bg: "bg-lime-50", text: "text-lime-800", border: "border-lime-200", gradient: ["#65a30d", "#84cc16"] };
    default:
      return { bg: "bg-orange-50", text: "text-orange-700", border: "border-orange-200", gradient: ["#ea580c", "#f97316"] };
  }
};

const getInitialsAvatar = (name: string, category: string) => {
  const initials = (name || "Beneficiary")
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "IWF";
  const { gradient } = getCategoryColors(category);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'>
    <defs>
      <linearGradient id='g' x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='${gradient[0]}' />
        <stop offset='100%' stop-color='${gradient[1]}' />
      </linearGradient>
    </defs>
    <rect width='160' height='160' rx='24' fill='url(#g)' />
    <text x='50%' y='54%' dominant-baseline='middle' text-anchor='middle' fill='#ffffff' font-family='system-ui, -apple-system, sans-serif' font-size='56' font-weight='800' letter-spacing='2'>${initials}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export default function StoriesManager() {
  const [stories, setStories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedCategory, setSelectedCategory] = useState("All Stories");
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [formData, setFormData] = useState({
    title: "",
    category: "Education",
    personName: "",
    village: "",
    state: "Bihar",
    excerpt: "",
    fullStory: "",
    quote: "",
    quoteBy: "",
    image: "",
    videoUrl: "",
    impactMetrics: "",
    featured: false,
    order: 0,
  });

  const loadStories = async (p = 1, force = false) => {
    setLoading(true);
    try {
      const res = await api.listStories(
        {
          page: p,
          limit: 10,
          category: selectedCategory === "All Stories" ? undefined : selectedCategory,
          search: searchQuery || undefined,
        },
        { force }
      );
      if (res.success && res.data) {
        setStories(res.data);
        setPage(res.pagination?.page || 1);
        setTotalPages(res.pagination?.pages || 1);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load success stories");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStories(page);
  }, [page, selectedCategory]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    loadStories(1, true);
  };

  const openAddModal = () => {
    setEditingId(null);
    setFormData({
      title: "",
      category: "Education",
      personName: "",
      village: "",
      state: "Bihar",
      excerpt: "",
      fullStory: "",
      quote: "",
      quoteBy: "",
      image: "",
      videoUrl: "",
      impactMetrics: "Verified Community Impact\nDirect Beneficiary Support",
      featured: false,
      order: 0,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: any) => {
    setEditingId(item._id);
    setFormData({
      title: item.title,
      category: item.category,
      personName: item.personName,
      village: item.village || "",
      state: item.state || "Bihar",
      excerpt: item.excerpt,
      fullStory: item.fullStory,
      quote: item.quote || "",
      quoteBy: item.quoteBy || "",
      image: item.image || "",
      videoUrl: item.videoUrl || "",
      impactMetrics: Array.isArray(item.impactMetrics)
        ? item.impactMetrics.join("\n")
        : item.impactMetrics || "",
      featured: Boolean(item.featured),
      order: item.order || 0,
    });
    setIsModalOpen(true);
  };

  // Upload image to Cloudflare R2
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
    const token = localStorage.getItem("islah_admin_token");
    const fd = new FormData();

    try {
      fd.append("file", await fitForUpload(file));
      fd.append("folder", "islah/stories");
      const res = await fetch(`${API_BASE_URL}/upload/single`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (data.success && data.file?.url) {
        setFormData((prev) => ({ ...prev, image: data.file.url }));
        toast.success("Story photo uploaded to Cloudflare R2");
      } else {
        toast.error(data.message || "Failed to upload photo");
      }
    } catch (err: any) {
      toast.error(err.message || "Upload failed");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title || !formData.personName || !formData.excerpt || !formData.fullStory) {
      toast.error("Please fill in all required fields");
      return;
    }

    const payload = {
      ...formData,
      impactMetrics: formData.impactMetrics.split("\n").map((s) => s.trim()).filter(Boolean),
    };

    try {
      if (editingId) {
        const res = await api.updateStory(editingId, payload);
        if (res.success) {
          toast.success("Success story updated successfully");
          setIsModalOpen(false);
          loadStories(page, true);
        } else {
          toast.error(res.message || "Failed to update story");
        }
      } else {
        const res = await api.createStory(payload);
        if (res.success) {
          toast.success("Success story published successfully");
          setIsModalOpen(false);
          loadStories(1, true);
        } else {
          toast.error(res.message || "Failed to publish");
        }
      }
    } catch (err: any) {
      toast.error(err.message || "Action failed");
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this success story?")) return;
    try {
      const res = await api.deleteStory(id);
      if (res.success) {
        toast.success("Success story deleted");
        loadStories(page, true);
      } else {
        toast.error(res.message || "Failed to delete");
      }
    } catch (err: any) {
      toast.error(err.message || "Deletion failed");
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-orange-500" />
            <span>Success Stories Manager</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Manage beneficiary narratives displayed on /media/success-stories
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => loadStories(page, true)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 shadow-2xs transition cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-orange-500" : ""}`} />
            <span>Refresh</span>
          </button>
          <Can do="cms.story:create">
            <button
              onClick={openAddModal}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition shadow-md shadow-orange-500/25 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Success Story</span>
            </button>
          </Can>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs">
        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto scrollbar-none">
          {["All Stories", ...STORY_CATEGORIES].map((c) => (
            <button
              key={c}
              onClick={() => {
                setSelectedCategory(c);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                selectedCategory === c
                  ? "bg-orange-500 text-white shadow-sm shadow-orange-500/25"
                  : "bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-64">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search stories..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-orange-500 transition"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        </form>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="p-16 flex flex-col items-center justify-center text-slate-400 gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
          <p className="text-xs">Loading success stories...</p>
        </div>
      ) : stories.length === 0 ? (
        <div className="p-16 rounded-2xl bg-white border border-slate-200 text-center text-slate-500 text-xs space-y-2">
          <Sparkles className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="font-bold text-slate-700">No success stories found in this category.</p>
          <p className="text-[11px] text-slate-400">Click "Add Success Story" to publish a new beneficiary journey.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {stories.map((item) => {
              const catColors = getCategoryColors(item.category);
              const fallbackAvatar = getInitialsAvatar(item.personName, item.category);

              return (
                <div
                  key={item._id}
                  className="p-5 rounded-2xl bg-white border border-slate-200/90 hover:border-slate-300 transition flex flex-col justify-between gap-4 group shadow-xs"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${catColors.bg} ${catColors.text} border ${catColors.border}`}>
                        {item.category}
                      </span>
                      <span className="text-xs text-slate-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        <span>{item.village ? `${item.village}, ${item.state}` : item.state}</span>
                      </span>
                    </div>

                    <div className="flex items-start gap-3">
                      <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-slate-200 bg-slate-100 flex items-center justify-center shadow-2xs">
                        <img
                          src={item.image || fallbackAvatar}
                          alt={item.personName}
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            target.onerror = null;
                            target.src = fallbackAvatar;
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 group-hover:text-orange-600 transition truncate">
                          {item.title}
                        </h3>
                        <div className="text-xs text-orange-600 font-semibold mt-0.5 flex items-center gap-1">
                          <span>Beneficiary:</span>
                          <span className="font-bold text-slate-800">{item.personName}</span>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      "{item.excerpt}"
                    </p>

                    {item.quote && (
                      <p className="text-xs italic text-emerald-900 bg-emerald-50 border-l-4 border-emerald-500 rounded-r-lg px-3 py-2 line-clamp-2">
                        “{item.quote}” <span className="not-italic font-semibold">— {item.quoteBy || item.personName}</span>
                      </p>
                    )}

                    {Array.isArray(item.impactMetrics) && item.impactMetrics.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {item.impactMetrics.map((m: string, idx: number) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[10px] font-medium text-slate-600 flex items-center gap-1"
                          >
                            <span className="text-emerald-600 font-bold">✓</span>
                            <span>{m}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                    <Can do="cms.story:edit">
                      <button
                        onClick={() => openEditModal(item)}
                        className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200 transition cursor-pointer"
                        title="Edit Story"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    </Can>
                    <Can do="cms.story:delete">
                      <button
                        onClick={() => handleDelete(item._id)}
                        className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition cursor-pointer"
                        title="Delete Story"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </Can>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-6">
              <button
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer shadow-2xs"
              >
                Previous
              </button>
              <span className="text-xs text-slate-500 px-2 font-mono">
                Page {page} of {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer shadow-2xs"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-2xl w-full shadow-2xl my-auto max-h-[calc(100vh-2rem)] sm:max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-5 sm:p-6 pb-4 border-b border-slate-200 shrink-0">
              <h3 className="text-base font-extrabold text-[#071527] flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-orange-500" />
                <span>{editingId ? "Edit Success Story" : "Publish New Success Story"}</span>
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex flex-col flex-1 overflow-hidden min-h-0">
              <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4 text-xs overscroll-contain">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">Story Title *</label>
                    <input
                      type="text"
                      required
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                      placeholder="e.g. From a Dream to a Bright Future"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 font-bold mb-1">Category *</label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                    >
                      {STORY_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">Beneficiary Name *</label>
                    <input
                      type="text"
                      required
                      value={formData.personName}
                      onChange={(e) => setFormData({ ...formData, personName: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                      placeholder="e.g. Anjali Kumari"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 font-bold mb-1">Village / District</label>
                    <input
                      type="text"
                      value={formData.village}
                      onChange={(e) => setFormData({ ...formData, village: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                      placeholder="Bathiya, Darbhanga"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 font-bold mb-1">State</label>
                    <input
                      type="text"
                      value={formData.state}
                      onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                      placeholder="Bihar"
                    />
                  </div>
                </div>

                {/* Story Photo */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="block text-slate-800 font-bold">
                      Beneficiary Photo (Stored in Cloudflare R2 or Edge CDN)
                    </label>
                    <span className="text-[10px] text-slate-500 font-medium">
                      Live Preview &amp; Smart Avatar Fallback
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    {/* Live Preview Thumbnail */}
                    <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-slate-300 bg-white shadow-2xs flex items-center justify-center relative group">
                      <img
                        src={formData.image || getInitialsAvatar(formData.personName || "Beneficiary", formData.category)}
                        alt="Preview"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          target.onerror = null;
                          target.src = getInitialsAvatar(formData.personName || "Beneficiary", formData.category);
                        }}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="flex-1 w-full space-y-1.5">
                      <div className="flex flex-col sm:flex-row items-center gap-2">
                        <input
                          type="text"
                          value={formData.image}
                          onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none font-mono text-[11px] focus:border-orange-500"
                          placeholder="https://pub-...r2.dev/islah/stories/photo.jpg"
                        />
                        <label className="w-full sm:w-auto shrink-0 flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold cursor-pointer transition shadow-sm">
                          <UploadCloud className="w-3.5 h-3.5" />
                          <span>{uploadingImage ? "Uploading..." : "Upload Photo"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleImageUpload}
                            disabled={uploadingImage}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        {formData.image
                          ? "Custom photo URL linked. If an external link fails, the gradient initials avatar is safely displayed."
                          : "No custom image? A vibrant gradient avatar with beneficiary initials will automatically display."}
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Short Excerpt (Card Summary) *</label>
                  <textarea
                    required
                    rows={2}
                    value={formData.excerpt}
                    onChange={(e) => setFormData({ ...formData, excerpt: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                    placeholder="1-2 sentences summarizing the change in their life"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Full Detailed Story *</label>
                  <textarea
                    required
                    rows={4}
                    value={formData.fullStory}
                    onChange={(e) => setFormData({ ...formData, fullStory: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                    placeholder="Complete narrative showing the background, intervention by IWF, and sustainable outcome..."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-slate-700 font-bold mb-1">Testimonial (shown on the story card)</label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={formData.quote}
                      onChange={(e) => setFormData({ ...formData, quote: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                      placeholder="In their own words, e.g. “ISLAH stood by us when no one else did.”"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">Testimonial By</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={formData.quoteBy}
                      onChange={(e) => setFormData({ ...formData, quoteBy: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                      placeholder="Defaults to beneficiary name"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Impact Metrics (one per line)</label>
                  <textarea
                    rows={2}
                    value={formData.impactMetrics}
                    onChange={(e) => setFormData({ ...formData, impactMetrics: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 outline-none focus:border-orange-500"
                    placeholder="Grade 10 Class Topper&#10;Full Merit Scholarship&#10;Aspiring Engineer"
                  />
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingImage}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold cursor-pointer shadow-md shadow-orange-500/25 transition disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Story</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

