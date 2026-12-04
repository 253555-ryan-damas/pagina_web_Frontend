import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { api } from "./services/api";
import {
  slugify,
  computeReadingStats,
  renderMarkdownToHtml,
  stripMarkdown,
  detectActiveFormats,
  applyMarkdownFormat,
} from "./utils/markdown";
import "./AdminPanel.css";

const TOKEN_STORAGE_KEY = "cms_token";
const TOKEN_EXP_STORAGE_KEY = "cms_token_exp";
const USER_STORAGE_KEY = "cms_user";

const ENTITIES = [
  { id: "blog", label: "Blog" },
  { id: "proyectos", label: "Proyectos" },
  { id: "perfil", label: "Perfil" },
  { id: "mensajes", label: "Bandeja de Mensajes" },
  { id: "comentarios", label: "Comentarios" },
];

const BLOG_FILTERS = [
  { id: "todos", label: "Todos" },
  { id: "borradores", label: "Borradores" },
  { id: "publicados", label: "Publicados" },
];

const TEXT_TOOLS = [
  { id: "h1", label: "H1", title: "Título 1", prefix: "# ", placeholder: "Título principal" },
  { id: "h2", label: "H2", title: "Título 2", prefix: "## ", placeholder: "Encabezado" },
  { id: "h3", label: "H3", title: "Título 3", prefix: "### ", placeholder: "Subtítulo" },
  { id: "bold", label: "Negrita", title: "Negrita (clic para activar/quitar)", wrap: "**", placeholder: "texto en negrita" },
  { id: "italic", label: "Cursiva", title: "Cursiva (clic para activar/quitar)", wrap: "*", placeholder: "texto en cursiva" },
  { id: "underline", label: "Subrayado", title: "Subrayado", wrapStart: "<u>", wrapEnd: "</u>", placeholder: "texto subrayado" },
  { id: "strike", label: "Tachado", title: "Tachado", wrap: "~~", placeholder: "texto tachado" },
];

const BLOCK_TOOLS = [
  { id: "list", label: "Lista", title: "Lista con viñetas", prefix: "- ", placeholder: "Elemento de lista" },
  { id: "olist", label: "1. Lista", title: "Lista numerada", prefix: "1. ", placeholder: "Primer elemento" },
  { id: "quote", label: "Cita", title: "Cita destacada", prefix: "> ", placeholder: "Cita destacada" },
  { id: "code", label: "Código", title: "Código en línea o bloque", codeBlock: true, placeholder: "const ejemplo = true;" },
];

const INSERT_TOOLS = [
  {
    id: "table",
    label: "Tabla",
    title: "Insertar tabla Markdown",
    blockSnippet: "| Columna 1 | Columna 2 |\n| --- | --- |\n| Dato 1 | Dato 2 |",
  },
  { id: "hr", label: "Separador", title: "Línea divisoria", blockSnippet: "---" },
];

const IMAGE_LAYOUTS = [
  { value: "center", label: "Mediana centrada" },
  { value: "full", label: "Ancho completo" },
  { value: "left", label: "Alineada izquierda" },
  { value: "right", label: "Alineada derecha" },
];

const hasValidStoredSession = () => {
  const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
  const exp = Number(sessionStorage.getItem(TOKEN_EXP_STORAGE_KEY) || "0");
  if (!token) return false;
  if (exp && Date.now() >= exp) {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_EXP_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
    return false;
  }
  return true;
};

export default function AdminPanel() {
  const [authorized, setAuthorized] = useState(hasValidStoredSession);
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState("");

  // Layout y UI global
  const [activeEntity, setActiveEntity] = useState("blog");
  const [focusMode, setFocusMode] = useState(false);
  const [previewTheme, setPreviewTheme] = useState("dark");
  const [apiStatus, setApiStatus] = useState("checking");
  const [notice, setNotice] = useState({ type: "success", text: "" });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Datos del CMS
  const [profileForm, setProfileForm] = useState({
    full_name: "",
    value_proposition: "",
    bio: "",
    avatar_url: "",
    github: "",
    skills: [],
    certificates: [],
  });
  const [skillInput, setSkillInput] = useState("");
  const [certDraft, setCertDraft] = useState({
    title: "",
    issuer: "",
    year: "",
    url: "",
  });

  const [projects, setProjects] = useState([]);
  const [articles, setArticles] = useState([]);
  const [messages, setMessages] = useState([]);
  const [comments, setComments] = useState([]);

  // Explorador izquierdo
  const [blogStatusFilter, setBlogStatusFilter] = useState("todos");
  const [searchQuery, setSearchQuery] = useState("");

  // Editor de Blog (crear o editar)
  const [editingArticleId, setEditingArticleId] = useState(null);
  const [slugLocked, setSlugLocked] = useState(false);
  const [articleForm, setArticleForm] = useState({
    title: "",
    slug: "",
    content: "",
    status: "BORRADOR",
  });
  const [cursorSel, setCursorSel] = useState({ start: 0, end: 0 });
  const markdownTextareaRef = useRef(null);

  // Drawers no bloqueantes para Enlace e Imagen
  const [activeToolDrawer, setActiveToolDrawer] = useState(null); // "link" | "image" | null
  const [linkDraft, setLinkDraft] = useState({ text: "", url: "https://" });
  const [imageDraft, setImageDraft] = useState({
    alt: "",
    url: "",
    layout: "center",
  });

  // Editor de Proyectos (crear o editar)
  const [editingProjectId, setEditingProjectId] = useState(null);
  const [projectForm, setProjectForm] = useState({
    title: "",
    description: "",
    image_url: "",
    repo_url: "",
    demo_url: "",
    tech_stack: "",
  });

  const [selectedMessageId, setSelectedMessageId] = useState(null);
  const [selectedCommentId, setSelectedCommentId] = useState(null);

  const mostrarAviso = useCallback((text, type = "success") => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) =>
        prev.text === text ? { type: "success", text: "" } : prev
      );
    }, 3500);
  }, []);

  const clearSession = useCallback((reason = "") => {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_EXP_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
    sessionStorage.removeItem("cms_auth");
    setAuthorized(false);
    setFocusMode(false);
    if (reason) {
      setLoginError(reason);
    }
  }, []);

  const handleUnauthorizedError = useCallback(
    (err) => {
      if (err?.status === 401) {
        clearSession(
          err.message || "Tu sesión expiró o el token no es válido. Inicia sesión nuevamente."
        );
        return true;
      }
      return false;
    },
    [clearSession]
  );

  // Cierre automático de sesión cuando expira el JWT
  useEffect(() => {
    if (!authorized) return;
    const exp = Number(sessionStorage.getItem(TOKEN_EXP_STORAGE_KEY) || "0");
    if (!exp) return;

    const remainingMs = exp - Date.now();
    if (remainingMs <= 0) {
      const id = window.setTimeout(
        () => clearSession("Tu sesión expiró. Inicia sesión nuevamente."),
        0
      );
      return () => window.clearTimeout(id);
    }

    const timer = window.setTimeout(() => {
      clearSession("Tu sesión expiró automáticamente por seguridad. Inicia sesión de nuevo.");
    }, remainingMs);

    return () => window.clearTimeout(timer);
  }, [authorized, clearSession]);

  const applyLoadedData = useCallback((prof, projs, arts, msgs, cmts) => {
    setProfileForm({
      full_name: prof.full_name || "",
      value_proposition: prof.value_proposition || "",
      bio: prof.bio || "",
      avatar_url: prof.avatar_url || "",
      github: prof.social_links?.github || "",
      skills: Array.isArray(prof.skills) ? prof.skills : [],
      certificates: Array.isArray(prof.certificates) ? prof.certificates : [],
    });
    setProjects(projs);
    setArticles(arts);
    setMessages(msgs);
    setComments(cmts);
    setSelectedMessageId((prev) =>
      prev && msgs.some((m) => m.message_id === prev)
        ? prev
        : msgs[0]?.message_id || null
    );
    setSelectedCommentId((prev) =>
      prev && cmts.some((c) => c.comment_id === prev)
        ? prev
        : cmts[0]?.comment_id || null
    );
    setApiStatus("online");
  }, []);

  const cargarTodo = useCallback(async () => {
    setApiStatus("checking");
    try {
      const [prof, projs, arts, msgs, cmts] = await Promise.all([
        api.getProfile(),
        api.getProjects(),
        api.getArticles(false),
        api.getMessages(),
        api.getAllComments(),
      ]);
      applyLoadedData(prof, projs, arts, msgs, cmts);
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        setApiStatus("offline");
        mostrarAviso(err.message || "Error al conectar con la API", "error");
      }
    }
  }, [applyLoadedData, handleUnauthorizedError, mostrarAviso]);

  useEffect(() => {
    if (!authorized) return;
    let cancelled = false;
    (async () => {
      try {
        const [prof, projs, arts, msgs, cmts] = await Promise.all([
          api.getProfile(),
          api.getProjects(),
          api.getArticles(false),
          api.getMessages(),
          api.getAllComments(),
        ]);
        if (!cancelled) {
          applyLoadedData(prof, projs, arts, msgs, cmts);
        }
      } catch (err) {
        if (!cancelled && !handleUnauthorizedError(err)) {
          setApiStatus("offline");
          mostrarAviso(err.message || "Error al conectar con la API", "error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authorized, applyLoadedData, handleUnauthorizedError, mostrarAviso]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && focusMode) {
        setFocusMode(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusMode]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError("");
    try {
      const data = await api.login(loginForm.username, loginForm.password);
      const expiresAtMs = Date.parse(data.expires_at) || Date.now() + data.expires_in * 1000;
      sessionStorage.setItem(TOKEN_STORAGE_KEY, data.access_token);
      sessionStorage.setItem(TOKEN_EXP_STORAGE_KEY, String(expiresAtMs));
      sessionStorage.setItem(USER_STORAGE_KEY, data.username);
      setLoginForm({ username: "", password: "" });
      setAuthorized(true);
    } catch (err) {
      setLoginError(err.message || "Credenciales inválidas");
    } finally {
      setLoggingIn(false);
    }
  };

  const resetArticleEditor = () => {
    setEditingArticleId(null);
    setSlugLocked(false);
    setActiveToolDrawer(null);
    setArticleForm({
      title: "",
      slug: "",
      content: "",
      status: "BORRADOR",
    });
    setCursorSel({ start: 0, end: 0 });
  };

  const resetProjectEditor = () => {
    setEditingProjectId(null);
    setProjectForm({
      title: "",
      description: "",
      image_url: "",
      repo_url: "",
      demo_url: "",
      tech_stack: "",
    });
  };

  const handleNewContent = () => {
    if (activeEntity === "proyectos") {
      resetProjectEditor();
    } else {
      setActiveEntity("blog");
      resetArticleEditor();
    }
  };

  const handleSelectEntity = (entityId) => {
    setActiveEntity(entityId);
    setSearchQuery("");
  };

  // --- Inserción / Toggle inteligente de sintaxis Markdown ---
  const syncSelectionFromTextarea = () => {
    const ta = markdownTextareaRef.current;
    if (!ta) return;
    setCursorSel({
      start: ta.selectionStart ?? 0,
      end: ta.selectionEnd ?? 0,
    });
  };

  const insertRawAtCursor = (snippet, selStartOffset = null, selEndOffset = null) => {
    const ta = markdownTextareaRef.current;
    const currentText = articleForm.content || "";
    const start = ta ? ta.selectionStart ?? cursorSel.start : cursorSel.start;
    const end = ta ? ta.selectionEnd ?? cursorSel.end : cursorSel.end;
    const before = currentText.slice(0, start);
    const after = currentText.slice(end);
    const nextContent = `${before}${snippet}${after}`;
    const nextStart = selStartOffset !== null ? start + selStartOffset : start + snippet.length;
    const nextEnd = selEndOffset !== null ? start + selEndOffset : start + snippet.length;

    setArticleForm((prev) => ({ ...prev, content: nextContent }));
    setCursorSel({ start: nextStart, end: nextEnd });

    if (ta) {
      window.requestAnimationFrame(() => {
        ta.focus();
        ta.setSelectionRange(nextStart, nextEnd);
      });
    }
  };

  const handleSmartFormat = (tool) => {
    const ta = markdownTextareaRef.current;
    const start = ta ? ta.selectionStart ?? cursorSel.start : cursorSel.start;
    const end = ta ? ta.selectionEnd ?? cursorSel.end : cursorSel.end;
    const { nextContent, nextStart, nextEnd } = applyMarkdownFormat(
      articleForm.content,
      start,
      end,
      tool
    );
    setArticleForm((prev) => ({ ...prev, content: nextContent }));
    setCursorSel({ start: nextStart, end: nextEnd });

    if (ta) {
      window.requestAnimationFrame(() => {
        ta.focus();
        ta.setSelectionRange(nextStart, nextEnd);
      });
    }
  };

  const handleInsertLinkFromDrawer = (e) => {
    e.preventDefault();
    const label = linkDraft.text.trim() || "enlace";
    const url = linkDraft.url.trim() || "https://";
    insertRawAtCursor(`[${label}](${url})`);
    setLinkDraft({ text: "", url: "https://" });
    setActiveToolDrawer(null);
  };

  const buildImageMarkdown = (altText, url, layout) => {
    const cleanAlt = (altText || "Imagen").replace(/[|\]]/g, "").trim() || "Imagen";
    return layout && layout !== "center"
      ? `![${cleanAlt}|${layout}](${url})`
      : `![${cleanAlt}](${url})`;
  };

  const insertImageIntoArticle = (altText, url, layout) => {
    const ta = markdownTextareaRef.current;
    const currentText = articleForm.content || "";
    const start = ta ? ta.selectionStart ?? cursorSel.start : currentText.length;
    const before = currentText.slice(0, start);
    const needsLeading = before.length > 0 && !before.endsWith("\n");
    const md = buildImageMarkdown(altText, url, layout);
    insertRawAtCursor(`${needsLeading ? "\n" : ""}${md}\n`);
  };

  const handleInsertImageFromDrawer = (e) => {
    e.preventDefault();
    const url = imageDraft.url.trim();
    if (!url) {
      mostrarAviso("Ingresa una URL o sube una imagen desde tu equipo.", "error");
      return;
    }
    insertImageIntoArticle(imageDraft.alt, url, imageDraft.layout);
    setImageDraft((prev) => ({ ...prev, alt: "", url: "" }));
    setActiveToolDrawer(null);
  };

  const handleUploadImage = async (file, onSuccess) => {
    if (!file) return;
    setUploading(true);
    try {
      const res = await api.uploadImage(file);
      onSuccess(res.url);
      mostrarAviso("Imagen subida y renderizada al instante");
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        mostrarAviso(err.message || "Error al subir la imagen", "error");
      }
    } finally {
      setUploading(false);
    }
  };

  // --- Operaciones Blog ---
  const handleSelectArticle = (article) => {
    setActiveEntity("blog");
    setEditingArticleId(article.article_id);
    setSlugLocked(true);
    setActiveToolDrawer(null);
    setArticleForm({
      title: article.title,
      slug: article.slug,
      content: article.content,
      status: article.status || "BORRADOR",
    });
    setCursorSel({ start: 0, end: 0 });
  };

  const handleTitleChange = (newTitle) => {
    setArticleForm((prev) => ({
      ...prev,
      title: newTitle,
      slug: slugLocked ? prev.slug : slugify(newTitle),
    }));
  };

  const handleSlugChange = (newSlug) => {
    setSlugLocked(true);
    setArticleForm((prev) => ({
      ...prev,
      slug: newSlug.toLowerCase().replace(/\s+/g, "-"),
    }));
  };

  const handleSaveArticle = async (targetStatus) => {
    const cleanTitle = articleForm.title.trim();
    const cleanSlug = slugify(articleForm.slug) || slugify(cleanTitle);
    const cleanContent = articleForm.content;

    if (!cleanTitle || !cleanSlug || !cleanContent.trim()) {
      mostrarAviso(
        "Completa el título, el slug y el contenido antes de guardar.",
        "error"
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        slug: cleanSlug,
        content: cleanContent,
        status: targetStatus,
      };

      let saved;
      if (editingArticleId) {
        saved = await api.updateArticle(editingArticleId, payload);
        mostrarAviso(
          targetStatus === "PUBLICADO"
            ? "Artículo actualizado y publicado"
            : "Borrador actualizado"
        );
      } else {
        saved = await api.createArticle(payload);
        setEditingArticleId(saved.article_id);
        setSlugLocked(true);
        mostrarAviso(
          targetStatus === "PUBLICADO"
            ? "Artículo publicado en el sitio público"
            : "Borrador guardado"
        );
      }

      setArticleForm({
        title: saved.title,
        slug: saved.slug,
        content: saved.content,
        status: saved.status,
      });
      await cargarTodo();
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        mostrarAviso(err.message || "Error al guardar el artículo", "error");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteArticle = async (articleId, e) => {
    e?.stopPropagation();
    if (!window.confirm("¿Eliminar este artículo permanentemente?")) return;
    try {
      await api.deleteArticle(articleId);
      if (editingArticleId === articleId) {
        resetArticleEditor();
      }
      await cargarTodo();
      mostrarAviso("Artículo eliminado");
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        mostrarAviso(err.message || "No se pudo eliminar el artículo", "error");
      }
    }
  };

  // --- Operaciones Proyectos ---
  const handleSelectProject = (project) => {
    setActiveEntity("proyectos");
    setEditingProjectId(project.project_id);
    setProjectForm({
      title: project.title,
      description: project.description,
      image_url: project.image_url || "",
      repo_url: project.repo_url || "",
      demo_url: project.demo_url || "",
      tech_stack: (project.tech_stack || []).join(", "),
    });
  };

  const handleSaveProject = async (e) => {
    e.preventDefault();
    const stackArray = projectForm.tech_stack
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const payload = {
      title: projectForm.title.trim(),
      description: projectForm.description.trim(),
      image_url: projectForm.image_url.trim() || null,
      repo_url: projectForm.repo_url.trim() || null,
      demo_url: projectForm.demo_url.trim() || null,
      tech_stack: stackArray.length ? stackArray : ["General"],
    };

    setSaving(true);
    try {
      if (editingProjectId) {
        await api.updateProject(editingProjectId, payload);
        mostrarAviso("Proyecto actualizado correctamente");
      } else {
        await api.createProject(payload);
        resetProjectEditor();
        mostrarAviso("Proyecto publicado en el portafolio");
      }
      await cargarTodo();
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        mostrarAviso(err.message || "Error al guardar el proyecto", "error");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProject = async (projectId, e) => {
    e?.stopPropagation();
    if (!window.confirm("¿Eliminar este proyecto permanentemente?")) return;
    try {
      await api.deleteProject(projectId);
      if (editingProjectId === projectId) {
        resetProjectEditor();
      }
      await cargarTodo();
      mostrarAviso("Proyecto eliminado");
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        mostrarAviso(err.message || "No se pudo eliminar el proyecto", "error");
      }
    }
  };

  // --- Operaciones Perfil ---
  const handleAddSkill = () => {
    const clean = skillInput.trim();
    if (!clean) return;
    if (profileForm.skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkillInput("");
      return;
    }
    setProfileForm((prev) => ({
      ...prev,
      skills: [...prev.skills, clean],
    }));
    setSkillInput("");
  };

  const handleRemoveSkill = (skillToRemove) => {
    setProfileForm((prev) => ({
      ...prev,
      skills: prev.skills.filter((s) => s !== skillToRemove),
    }));
  };

  const handleAddCertificate = () => {
    const title = certDraft.title.trim();
    const issuer = certDraft.issuer.trim();
    const year = certDraft.year.trim();
    if (!title || !issuer || !year) {
      mostrarAviso(
        "Completa título, institución y año del certificado.",
        "error"
      );
      return;
    }
    setProfileForm((prev) => ({
      ...prev,
      certificates: [
        ...prev.certificates,
        {
          title,
          issuer,
          year,
          url: certDraft.url.trim() || null,
        },
      ],
    }));
    setCertDraft({ title: "", issuer: "", year: "", url: "" });
  };

  const handleRemoveCertificate = (idx) => {
    setProfileForm((prev) => ({
      ...prev,
      certificates: prev.certificates.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateProfile({
        full_name: profileForm.full_name,
        value_proposition: profileForm.value_proposition,
        bio: profileForm.bio,
        avatar_url: profileForm.avatar_url.trim() || null,
        skills: profileForm.skills,
        certificates: profileForm.certificates,
        social_links: profileForm.github ? { github: profileForm.github } : {},
      });
      await cargarTodo();
      mostrarAviso("Perfil actualizado correctamente");
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        mostrarAviso(err.message || "Error al actualizar el perfil", "error");
      }
    } finally {
      setSaving(false);
    }
  };

  // --- Moderación ---
  const handleDeleteMessage = async (messageId, e) => {
    e?.stopPropagation();
    if (!window.confirm("¿Eliminar este mensaje de la bandeja?")) return;
    try {
      await api.deleteMessage(messageId);
      await cargarTodo();
      mostrarAviso("Mensaje eliminado");
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        mostrarAviso(err.message || "No se pudo eliminar el mensaje", "error");
      }
    }
  };

  const handleDeleteComment = async (commentId, e) => {
    e?.stopPropagation();
    if (!window.confirm("¿Eliminar este comentario permanentemente?")) return;
    try {
      await api.deleteComment(commentId);
      await cargarTodo();
      mostrarAviso("Comentario eliminado");
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        mostrarAviso(err.message || "No se pudo eliminar el comentario", "error");
      }
    }
  };

  // --- Derivados ---
  const articleTitleMap = useMemo(() => {
    const map = {};
    for (const art of articles) {
      map[art.article_id] = art.title;
    }
    return map;
  }, [articles]);

  const activeFormats = useMemo(
    () =>
      detectActiveFormats(
        articleForm.content,
        cursorSel.start,
        cursorSel.end
      ),
    [articleForm.content, cursorSel]
  );

  const filteredArticles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return articles.filter((art) => {
      if (blogStatusFilter === "borradores" && art.status !== "BORRADOR") {
        return false;
      }
      if (blogStatusFilter === "publicados" && art.status !== "PUBLICADO") {
        return false;
      }
      if (!query) return true;
      return (
        art.title.toLowerCase().includes(query) ||
        art.slug.toLowerCase().includes(query)
      );
    });
  }, [articles, blogStatusFilter, searchQuery]);

  const filteredProjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return projects;
    return projects.filter(
      (proj) =>
        proj.title.toLowerCase().includes(query) ||
        (proj.tech_stack || []).some((t) => t.toLowerCase().includes(query))
    );
  }, [projects, searchQuery]);

  const filteredMessages = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return messages;
    return messages.filter(
      (msg) =>
        msg.sender_name.toLowerCase().includes(query) ||
        msg.sender_email.toLowerCase().includes(query) ||
        msg.subject.toLowerCase().includes(query)
    );
  }, [messages, searchQuery]);

  const filteredComments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return comments;
    return comments.filter((c) => {
      const articleTitle = (articleTitleMap[c.article_id] || "").toLowerCase();
      return (
        c.author_name.toLowerCase().includes(query) ||
        c.content.toLowerCase().includes(query) ||
        articleTitle.includes(query)
      );
    });
  }, [comments, searchQuery, articleTitleMap]);

  const selectedMessage = useMemo(
    () =>
      messages.find((m) => m.message_id === selectedMessageId) ||
      messages[0] ||
      null,
    [messages, selectedMessageId]
  );

  const selectedComment = useMemo(
    () =>
      comments.find((c) => c.comment_id === selectedCommentId) ||
      comments[0] ||
      null,
    [comments, selectedCommentId]
  );

  const readingStats = useMemo(
    () => computeReadingStats(articleForm.content),
    [articleForm.content]
  );

  const renderedPreviewHtml = useMemo(
    () => renderMarkdownToHtml(articleForm.content),
    [articleForm.content]
  );

  const entityCounts = {
    blog: articles.length,
    proyectos: projects.length,
    perfil: null,
    mensajes: messages.length,
    comentarios: comments.length,
  };

  if (!authorized) {
    return (
      <div className="cms-login-shell">
        <div className="cms-login-card">
          <div className="cms-login-badge">Autenticación JWT · Sesión 4h</div>
          <h2>Estudio Editorial CMS</h2>
          <p>
            Inicia sesión con tus credenciales administrativas para gestionar el contenido del portafolio y blog.
          </p>
          <form onSubmit={handleLogin} className="cms-login-form">
            <div className="cms-field-group">
              <label className="cms-field-label" htmlFor="cms-username">
                Usuario
              </label>
              <input
                id="cms-username"
                type="text"
                className="cms-input"
                placeholder="Nombre de usuario"
                autoComplete="username"
                autoFocus
                required
                value={loginForm.username}
                onChange={(e) =>
                  setLoginForm({ ...loginForm, username: e.target.value })
                }
              />
            </div>

            <div className="cms-field-group">
              <label className="cms-field-label" htmlFor="cms-password">
                Contraseña
              </label>
              <div className="cms-password-wrap">
                <input
                  id="cms-password"
                  type={showPassword ? "text" : "password"}
                  className="cms-input"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  value={loginForm.password}
                  onChange={(e) =>
                    setLoginForm({ ...loginForm, password: e.target.value })
                  }
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="cms-password-toggle"
                >
                  {showPassword ? "Ocultar" : "Mostrar"}
                </button>
              </div>
            </div>

            {loginError && <p className="cms-login-error">{loginError}</p>}

            <button
              type="submit"
              disabled={loggingIn}
              className="cms-btn cms-btn-primary"
              style={{ padding: "0.68rem 1rem", fontWeight: 600 }}
            >
              {loggingIn ? "Verificando..." : "Iniciar sesión"}
            </button>
            <a href="/" className="cms-btn cms-btn-ghost">
              ← Volver al sitio público
            </a>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="cms-shell">
      {/* BARRA SUPERIOR */}
      <header className="cms-topbar">
        <div className="cms-brand">
          <div className="cms-brand-mark">E</div>
          <h1 className="cms-brand-title">Estudio Editorial</h1>
          <span className="cms-brand-sub">
            {ENTITIES.find((e) => e.id === activeEntity)?.label}
          </span>
        </div>

        <div className="cms-topbar-actions">
          <button
            type="button"
            onClick={cargarTodo}
            className={`cms-api-pill cms-api-pill--${apiStatus}`}
            title="Haz clic para verificar conexión con FastAPI"
          >
            <span className="cms-api-dot" />
            <span>
              {apiStatus === "online"
                ? "API conectada"
                : apiStatus === "checking"
                ? "Sincronizando..."
                : "API sin conexión"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFocusMode((prev) => !prev)}
            className={`cms-btn ${focusMode ? "cms-btn-active" : "cms-btn-secondary"}`}
            title="Ocultar paneles laterales para escribir sin distracciones (Esc para salir)"
          >
            {focusMode ? "Salir de enfoque" : "Modo enfoque"}
          </button>

          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="cms-btn cms-btn-ghost"
          >
            Ver sitio público ↗
          </a>

          <button
            type="button"
            onClick={() => clearSession("")}
            className="cms-btn cms-btn-ghost"
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      {/* WORKSPACE DE 3 COLUMNAS */}
      <div
        className={`cms-workspace ${focusMode ? "cms-workspace--focus" : ""}`}
      >
        {/* COLUMNA IZQUIERDA */}
        <aside className="cms-sidebar">
          <button
            type="button"
            onClick={handleNewContent}
            className="cms-btn cms-btn-primary cms-new-btn"
          >
            + Nuevo contenido
          </button>

          <nav className="cms-entity-nav" aria-label="Secciones del CMS">
            {ENTITIES.map((entity) => (
              <button
                key={entity.id}
                type="button"
                onClick={() => handleSelectEntity(entity.id)}
                className={`cms-entity-btn ${
                  activeEntity === entity.id ? "cms-entity-btn--active" : ""
                }`}
              >
                <span>{entity.label}</span>
                {entityCounts[entity.id] !== null && (
                  <span className="cms-entity-count">
                    {entityCounts[entity.id]}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="cms-explorer-divider" />

          {activeEntity === "blog" && (
            <>
              <div className="cms-filter-tabs" role="tablist">
                {BLOG_FILTERS.map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    role="tab"
                    aria-selected={blogStatusFilter === filter.id}
                    onClick={() => setBlogStatusFilter(filter.id)}
                    className={`cms-filter-tab ${
                      blogStatusFilter === filter.id
                        ? "cms-filter-tab--active"
                        : ""
                    }`}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>

              <input
                type="search"
                className="cms-search-input"
                placeholder="Buscar por título o slug..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <div className="cms-explorer-list">
                {filteredArticles.length === 0 ? (
                  <div className="cms-explorer-empty">
                    No hay artículos que coincidan con el filtro actual.
                  </div>
                ) : (
                  filteredArticles.map((art) => (
                    <div
                      key={art.article_id}
                      onClick={() => handleSelectArticle(art)}
                      className={`cms-explorer-item ${
                        editingArticleId === art.article_id
                          ? "cms-explorer-item--selected"
                          : ""
                      }`}
                    >
                      <div className="cms-explorer-item-top">
                        <h4 className="cms-explorer-item-title">{art.title}</h4>
                        <span
                          className={`cms-status-badge ${
                            art.status === "PUBLICADO"
                              ? "cms-status-badge--published"
                              : "cms-status-badge--draft"
                          }`}
                        >
                          {art.status === "PUBLICADO" ? "Publicado" : "Borrador"}
                        </span>
                      </div>
                      <div className="cms-explorer-item-meta">/{art.slug}</div>
                      <div className="cms-explorer-item-actions">
                        <button
                          type="button"
                          className="cms-btn-edit-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectArticle(art);
                          }}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="cms-btn-danger-sm"
                          onClick={(e) => handleDeleteArticle(art.article_id, e)}
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeEntity === "proyectos" && (
            <>
              <input
                type="search"
                className="cms-search-input"
                placeholder="Buscar proyecto o tecnología..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <div className="cms-explorer-list">
                {filteredProjects.length === 0 ? (
                  <div className="cms-explorer-empty">
                    No se encontraron proyectos.
                  </div>
                ) : (
                  filteredProjects.map((proj) => (
                    <div
                      key={proj.project_id}
                      onClick={() => handleSelectProject(proj)}
                      className={`cms-explorer-item ${
                        editingProjectId === proj.project_id
                          ? "cms-explorer-item--selected"
                          : ""
                      }`}
                    >
                      <div className="cms-explorer-item-top">
                        <h4 className="cms-explorer-item-title">{proj.title}</h4>
                      </div>
                      <div className="cms-explorer-item-meta">
                        {(proj.tech_stack || []).join(" · ")}
                      </div>
                      <div className="cms-explorer-item-actions">
                        <button
                          type="button"
                          className="cms-btn-edit-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectProject(proj);
                          }}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="cms-btn-danger-sm"
                          onClick={(e) => handleDeleteProject(proj.project_id, e)}
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeEntity === "mensajes" && (
            <>
              <input
                type="search"
                className="cms-search-input"
                placeholder="Filtrar remitente o asunto..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <div className="cms-explorer-list">
                {filteredMessages.length === 0 ? (
                  <div className="cms-explorer-empty">
                    No hay mensajes en la bandeja.
                  </div>
                ) : (
                  filteredMessages.map((msg) => (
                    <div
                      key={msg.message_id}
                      onClick={() => setSelectedMessageId(msg.message_id)}
                      className={`cms-explorer-item ${
                        selectedMessage?.message_id === msg.message_id
                          ? "cms-explorer-item--selected"
                          : ""
                      }`}
                    >
                      <div className="cms-explorer-item-top">
                        <h4 className="cms-explorer-item-title">{msg.subject}</h4>
                      </div>
                      <div className="cms-explorer-item-meta">
                        {msg.sender_name} ·{" "}
                        {new Date(msg.received_at).toLocaleDateString()}
                      </div>
                      <div className="cms-explorer-item-actions">
                        <button
                          type="button"
                          className="cms-btn-danger-sm"
                          onClick={(e) => handleDeleteMessage(msg.message_id, e)}
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeEntity === "comentarios" && (
            <>
              <input
                type="search"
                className="cms-search-input"
                placeholder="Buscar autor, artículo o texto..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <div className="cms-explorer-list">
                {filteredComments.length === 0 ? (
                  <div className="cms-explorer-empty">
                    No hay comentarios registrados.
                  </div>
                ) : (
                  filteredComments.map((cmt) => (
                    <div
                      key={cmt.comment_id}
                      onClick={() => setSelectedCommentId(cmt.comment_id)}
                      className={`cms-explorer-item ${
                        selectedComment?.comment_id === cmt.comment_id
                          ? "cms-explorer-item--selected"
                          : ""
                      }`}
                    >
                      <div className="cms-explorer-item-top">
                        <h4 className="cms-explorer-item-title">
                          {cmt.author_name}
                        </h4>
                      </div>
                      <div className="cms-explorer-item-meta">
                        {articleTitleMap[cmt.article_id] || "Artículo"} ·{" "}
                        {new Date(cmt.created_at).toLocaleDateString()}
                      </div>
                      <div className="cms-explorer-item-actions">
                        <button
                          type="button"
                          className="cms-btn-danger-sm"
                          onClick={(e) => handleDeleteComment(cmt.comment_id, e)}
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeEntity === "perfil" && (
            <div className="cms-explorer-empty">
              Edita tu foto circular, lenguajes, certificados y biografía en el lienzo central.
            </div>
          )}
        </aside>

        {/* COLUMNA CENTRAL */}
        <main className="cms-editor-column">
          <div className="cms-editor-inner">
            {activeEntity === "blog" && (
              <>
                <div className="cms-editor-header">
                  <div className="cms-editor-heading">
                    <h2>
                      {editingArticleId ? "Editar artículo" : "Nuevo artículo"}
                    </h2>
                    <span
                      className={`cms-status-badge ${
                        articleForm.status === "PUBLICADO"
                          ? "cms-status-badge--published"
                          : "cms-status-badge--draft"
                      }`}
                    >
                      {articleForm.status === "PUBLICADO"
                        ? "PUBLICADO"
                        : "BORRADOR"}
                    </span>
                  </div>
                  {editingArticleId && (
                    <button
                      type="button"
                      onClick={resetArticleEditor}
                      className="cms-btn cms-btn-ghost"
                    >
                      + Crear nuevo
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  className="cms-title-input"
                  placeholder="Título del artículo..."
                  value={articleForm.title}
                  onChange={(e) => handleTitleChange(e.target.value)}
                />

                <div className="cms-slug-row">
                  <span className="cms-slug-prefix">/blog/</span>
                  <input
                    type="text"
                    className="cms-slug-input"
                    placeholder="slug-del-articulo"
                    value={articleForm.slug}
                    onChange={(e) => handleSlugChange(e.target.value)}
                  />
                  <button
                    type="button"
                    className="cms-btn-edit-sm"
                    onClick={() => {
                      setSlugLocked(false);
                      setArticleForm((prev) => ({
                        ...prev,
                        slug: slugify(prev.title),
                      }));
                    }}
                    title="Regenerar slug desde el título"
                  >
                    Auto
                  </button>
                </div>

                <div className="cms-md-editor">
                  <div
                    className="cms-md-toolbar"
                    role="toolbar"
                    aria-label="Herramientas de formato"
                  >
                    <div className="cms-toolbar-group" aria-label="Formato de texto">
                      {TEXT_TOOLS.map((tool) => (
                        <button
                          key={tool.id}
                          type="button"
                          title={tool.title}
                          onClick={() => handleSmartFormat(tool)}
                          className={`cms-md-tool-btn ${
                            activeFormats[tool.id] ? "cms-md-tool-btn--active" : ""
                          }`}
                        >
                          {tool.label}
                        </button>
                      ))}
                    </div>

                    <div className="cms-toolbar-group" aria-label="Listas y bloques">
                      {BLOCK_TOOLS.map((tool) => (
                        <button
                          key={tool.id}
                          type="button"
                          title={tool.title}
                          onClick={() => handleSmartFormat(tool)}
                          className={`cms-md-tool-btn ${
                            activeFormats[tool.id] ? "cms-md-tool-btn--active" : ""
                          }`}
                        >
                          {tool.label}
                        </button>
                      ))}
                    </div>

                    <div className="cms-toolbar-group" aria-label="Multimedia y tablas">
                      {INSERT_TOOLS.map((tool) => (
                        <button
                          key={tool.id}
                          type="button"
                          title={tool.title}
                          onClick={() => handleSmartFormat(tool)}
                          className="cms-md-tool-btn"
                        >
                          {tool.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        title="Insertar enlace"
                        onClick={() =>
                          setActiveToolDrawer((prev) =>
                            prev === "link" ? null : "link"
                          )
                        }
                        className={`cms-md-tool-btn ${
                          activeToolDrawer === "link" ? "cms-md-tool-btn--active" : ""
                        }`}
                      >
                        Enlace
                      </button>
                      <button
                        type="button"
                        title="Subir o insertar imagen"
                        onClick={() =>
                          setActiveToolDrawer((prev) =>
                            prev === "image" ? null : "image"
                          )
                        }
                        className={`cms-md-tool-btn ${
                          activeToolDrawer === "image" ? "cms-md-tool-btn--active" : ""
                        }`}
                      >
                        Imagen
                      </button>
                    </div>
                  </div>

                  {activeToolDrawer === "link" && (
                    <form
                      onSubmit={handleInsertLinkFromDrawer}
                      className="cms-inline-drawer"
                    >
                      <input
                        type="text"
                        className="cms-input"
                        placeholder="Texto visible del enlace"
                        value={linkDraft.text}
                        onChange={(e) =>
                          setLinkDraft({ ...linkDraft, text: e.target.value })
                        }
                      />
                      <input
                        type="url"
                        className="cms-input"
                        placeholder="https://..."
                        required
                        value={linkDraft.url}
                        onChange={(e) =>
                          setLinkDraft({ ...linkDraft, url: e.target.value })
                        }
                      />
                      <button type="submit" className="cms-btn cms-btn-primary">
                        Insertar
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveToolDrawer(null)}
                        className="cms-btn cms-btn-ghost"
                      >
                        Cancelar
                      </button>
                    </form>
                  )}

                  {activeToolDrawer === "image" && (
                    <form
                      onSubmit={handleInsertImageFromDrawer}
                      className="cms-inline-drawer"
                    >
                      {imageDraft.url && (
                        <img
                          src={imageDraft.url}
                          alt={imageDraft.alt || "Miniatura"}
                          className="cms-drawer-thumb"
                        />
                      )}
                      <input
                        type="text"
                        className="cms-input"
                        placeholder="Pie o texto alternativo (opcional)"
                        value={imageDraft.alt}
                        onChange={(e) =>
                          setImageDraft({ ...imageDraft, alt: e.target.value })
                        }
                      />
                      <select
                        className="cms-select"
                        aria-label="Alineación y tamaño de imagen"
                        value={imageDraft.layout}
                        onChange={(e) =>
                          setImageDraft({ ...imageDraft, layout: e.target.value })
                        }
                      >
                        {IMAGE_LAYOUTS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="url"
                        className="cms-input"
                        placeholder="Pega una URL o sube desde PC..."
                        value={imageDraft.url}
                        onChange={(e) =>
                          setImageDraft({ ...imageDraft, url: e.target.value })
                        }
                      />
                      <label className="cms-upload-label">
                        <span>{uploading ? "Subiendo..." : "Subir desde PC"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={uploading}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            const defaultAlt =
                              imageDraft.alt.trim() ||
                              (file?.name ? file.name.replace(/\.[^.]+$/, "") : "Imagen");
                            handleUploadImage(file, (url) => {
                              setImageDraft((prev) => ({
                                ...prev,
                                alt: defaultAlt,
                                url,
                              }));
                              insertImageIntoArticle(
                                defaultAlt,
                                url,
                                imageDraft.layout
                              );
                            });
                          }}
                        />
                      </label>
                      <button type="submit" className="cms-btn cms-btn-primary">
                        Insertar URL
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveToolDrawer(null)}
                        className="cms-btn cms-btn-ghost"
                      >
                        Cerrar
                      </button>
                    </form>
                  )}

                  <textarea
                    ref={markdownTextareaRef}
                    className="cms-md-textarea"
                    placeholder="Escribe tu artículo... Selecciona texto y usa los botones superiores para dar formato o desactivarlo al instante."
                    value={articleForm.content}
                    onSelect={syncSelectionFromTextarea}
                    onClick={syncSelectionFromTextarea}
                    onKeyUp={syncSelectionFromTextarea}
                    onChange={(e) => {
                      setArticleForm((prev) => ({
                        ...prev,
                        content: e.target.value,
                      }));
                      setCursorSel({
                        start: e.target.selectionStart ?? 0,
                        end: e.target.selectionEnd ?? 0,
                      });
                    }}
                  />
                </div>

                <div className="cms-editor-footer">
                  <div className="cms-reading-stats">
                    <span>{readingStats.words} palabras</span>
                    <span>·</span>
                    <span>{readingStats.characters} caracteres</span>
                    <span>·</span>
                    <span>~{readingStats.readingMinutes} min de lectura</span>
                  </div>

                  <div className="cms-editor-actions">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveArticle("BORRADOR")}
                      className="cms-btn cms-btn-secondary"
                    >
                      {saving ? "Guardando..." : "Guardar Borrador"}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveArticle("PUBLICADO")}
                      className="cms-btn cms-btn-primary"
                    >
                      {saving ? "Publicando..." : "Publicar Ahora"}
                    </button>
                  </div>
                </div>
              </>
            )}

            {activeEntity === "proyectos" && (
              <>
                <div className="cms-editor-header">
                  <div className="cms-editor-heading">
                    <h2>
                      {editingProjectId ? "Editar proyecto" : "Nuevo proyecto"}
                    </h2>
                  </div>
                  {editingProjectId && (
                    <button
                      type="button"
                      onClick={resetProjectEditor}
                      className="cms-btn cms-btn-ghost"
                    >
                      + Crear nuevo
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveProject} className="cms-editor-inner">
                  <div className="cms-field-group">
                    <label className="cms-field-label">Título del proyecto</label>
                    <input
                      type="text"
                      required
                      className="cms-input"
                      placeholder="Ej. Plataforma Editorial API-First"
                      value={projectForm.title}
                      onChange={(e) =>
                        setProjectForm({ ...projectForm, title: e.target.value })
                      }
                    />
                  </div>

                  <div className="cms-field-group">
                    <label className="cms-field-label">Descripción</label>
                    <textarea
                      rows="4"
                      required
                      className="cms-textarea"
                      placeholder="Describe el problema, arquitectura y resultados del proyecto..."
                      value={projectForm.description}
                      onChange={(e) =>
                        setProjectForm({
                          ...projectForm,
                          description: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="cms-field-group">
                    <label className="cms-field-label">
                      Portada del proyecto (URL o subir imagen)
                    </label>
                    <div className="cms-avatar-editor">
                      <input
                        type="url"
                        className="cms-input"
                        style={{ flex: 1 }}
                        placeholder="https://..."
                        value={projectForm.image_url}
                        onChange={(e) =>
                          setProjectForm({
                            ...projectForm,
                            image_url: e.target.value,
                          })
                        }
                      />
                      <label className="cms-upload-label">
                        <span>{uploading ? "Subiendo..." : "Subir imagen"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={uploading}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            handleUploadImage(file, (url) =>
                              setProjectForm((prev) => ({
                                ...prev,
                                image_url: url,
                              }))
                            );
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="cms-two-col">
                    <div className="cms-field-group">
                      <label className="cms-field-label">
                        URL de Repositorio (opcional)
                      </label>
                      <input
                        type="url"
                        className="cms-input"
                        placeholder="https://github.com/usuario/repo"
                        value={projectForm.repo_url}
                        onChange={(e) =>
                          setProjectForm({
                            ...projectForm,
                            repo_url: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="cms-field-group">
                      <label className="cms-field-label">
                        URL de Demo en Vivo (opcional)
                      </label>
                      <input
                        type="url"
                        className="cms-input"
                        placeholder="https://mi-proyecto.dev"
                        value={projectForm.demo_url}
                        onChange={(e) =>
                          setProjectForm({
                            ...projectForm,
                            demo_url: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="cms-field-group">
                    <label className="cms-field-label">
                      Stack tecnológico (separado por comas)
                    </label>
                    <input
                      type="text"
                      required
                      className="cms-input"
                      placeholder="Python, FastAPI, SQLite, React"
                      value={projectForm.tech_stack}
                      onChange={(e) =>
                        setProjectForm({
                          ...projectForm,
                          tech_stack: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="cms-editor-footer">
                    <span className="cms-reading-stats">
                      {editingProjectId
                        ? "Editando proyecto existente"
                        : "Se mostrará en el portafolio público"}
                    </span>
                    <div className="cms-editor-actions">
                      <button
                        type="submit"
                        disabled={saving}
                        className="cms-btn cms-btn-primary"
                      >
                        {saving
                          ? "Guardando..."
                          : editingProjectId
                          ? "Guardar cambios"
                          : "Publicar proyecto"}
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}

            {activeEntity === "perfil" && (
              <>
                <div className="cms-editor-header">
                  <div className="cms-editor-heading">
                    <h2>Perfil público, habilidades y certificados</h2>
                  </div>
                </div>

                <form onSubmit={handleSaveProfile} className="cms-editor-inner">
                  <div className="cms-field-group">
                    <label className="cms-field-label">Foto de perfil (Avatar)</label>
                    <div className="cms-avatar-editor">
                      {profileForm.avatar_url ? (
                        <img
                          src={profileForm.avatar_url}
                          alt="Avatar"
                          className="cms-avatar-preview"
                        />
                      ) : (
                        <div className="cms-avatar-placeholder">Sin foto</div>
                      )}

                      <input
                        type="url"
                        className="cms-input"
                        style={{ flex: 1 }}
                        placeholder="Pega una URL o sube una foto..."
                        value={profileForm.avatar_url}
                        onChange={(e) =>
                          setProfileForm({
                            ...profileForm,
                            avatar_url: e.target.value,
                          })
                        }
                      />

                      <label className="cms-upload-label">
                        <span>{uploading ? "Subiendo..." : "Subir foto"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={uploading}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            handleUploadImage(file, (url) =>
                              setProfileForm((prev) => ({
                                ...prev,
                                avatar_url: url,
                              }))
                            );
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="cms-two-col">
                    <div className="cms-field-group">
                      <label className="cms-field-label">Nombre completo</label>
                      <input
                        type="text"
                        required
                        className="cms-input"
                        value={profileForm.full_name}
                        onChange={(e) =>
                          setProfileForm({
                            ...profileForm,
                            full_name: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="cms-field-group">
                      <label className="cms-field-label">Enlace de GitHub</label>
                      <input
                        type="url"
                        className="cms-input"
                        placeholder="https://github.com/usuario"
                        value={profileForm.github}
                        onChange={(e) =>
                          setProfileForm({
                            ...profileForm,
                            github: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="cms-field-group">
                    <label className="cms-field-label">Propuesta de valor</label>
                    <input
                      type="text"
                      required
                      className="cms-input"
                      value={profileForm.value_proposition}
                      onChange={(e) =>
                        setProfileForm({
                          ...profileForm,
                          value_proposition: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="cms-field-group">
                    <label className="cms-field-label">Biografía profesional</label>
                    <textarea
                      rows="4"
                      required
                      className="cms-textarea"
                      value={profileForm.bio}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, bio: e.target.value })
                      }
                    />
                  </div>

                  <div className="cms-field-group">
                    <label className="cms-field-label">
                      Lenguajes y Tecnologías
                    </label>
                    <div className="cms-avatar-editor">
                      <input
                        type="text"
                        className="cms-input"
                        style={{ flex: 1 }}
                        placeholder="Ej. TypeScript, Python, Docker..."
                        value={skillInput}
                        onChange={(e) => setSkillInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddSkill();
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={handleAddSkill}
                        className="cms-btn cms-btn-secondary"
                      >
                        + Agregar
                      </button>
                    </div>
                    {profileForm.skills.length > 0 && (
                      <div className="cms-chip-row">
                        {profileForm.skills.map((skill) => (
                          <span key={skill} className="cms-chip">
                            {skill}
                            <button
                              type="button"
                              aria-label={`Quitar ${skill}`}
                              onClick={() => handleRemoveSkill(skill)}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="cms-field-group">
                    <label className="cms-field-label">
                      Certificados y Logros
                    </label>
                    <div className="cms-cert-add-grid">
                      <input
                        type="text"
                        className="cms-input"
                        placeholder="Título del certificado"
                        value={certDraft.title}
                        onChange={(e) =>
                          setCertDraft({ ...certDraft, title: e.target.value })
                        }
                      />
                      <input
                        type="text"
                        className="cms-input"
                        placeholder="Institución / Emisor"
                        value={certDraft.issuer}
                        onChange={(e) =>
                          setCertDraft({ ...certDraft, issuer: e.target.value })
                        }
                      />
                      <input
                        type="text"
                        className="cms-input"
                        placeholder="Año (ej. 2026)"
                        value={certDraft.year}
                        onChange={(e) =>
                          setCertDraft({ ...certDraft, year: e.target.value })
                        }
                      />
                      <input
                        type="url"
                        className="cms-input"
                        placeholder="URL credencial (opcional)"
                        value={certDraft.url}
                        onChange={(e) =>
                          setCertDraft({ ...certDraft, url: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={handleAddCertificate}
                        className="cms-btn cms-btn-secondary"
                      >
                        + Agregar certificado
                      </button>
                    </div>

                    {profileForm.certificates.length > 0 && (
                      <div className="cms-cert-list">
                        {profileForm.certificates.map((cert, idx) => (
                          <div key={idx} className="cms-cert-row">
                            <div>
                              <strong>{cert.title}</strong>
                              <div style={{ fontSize: "0.8rem", color: "#9ca3af" }}>
                                {cert.issuer} · {cert.year}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="cms-btn-danger-sm"
                              onClick={() => handleRemoveCertificate(idx)}
                            >
                              Quitar
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="cms-editor-footer">
                    <span className="cms-reading-stats">
                      Los cambios se reflejan en el sitio público
                    </span>
                    <div className="cms-editor-actions">
                      <button
                        type="submit"
                        disabled={saving}
                        className="cms-btn cms-btn-primary"
                      >
                        {saving ? "Guardando..." : "Guardar cambios del perfil"}
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}

            {activeEntity === "mensajes" && (
              <>
                <div className="cms-editor-header">
                  <div className="cms-editor-heading">
                    <h2>Bandeja de mensajes recibidos</h2>
                  </div>
                  <div className="cms-editor-actions">
                    <span className="cms-reading-stats">
                      {messages.length} mensajes
                    </span>
                    {selectedMessage && (
                      <button
                        type="button"
                        onClick={(e) =>
                          handleDeleteMessage(selectedMessage.message_id, e)
                        }
                        className="cms-btn-danger-sm"
                      >
                        Eliminar mensaje
                      </button>
                    )}
                  </div>
                </div>

                {!selectedMessage ? (
                  <div className="cms-explorer-empty">
                    Aún no has recibido mensajes desde el formulario público.
                  </div>
                ) : (
                  <article className="cms-message-detail">
                    <div className="cms-message-detail-meta">
                      <strong>
                        {selectedMessage.sender_name} (
                        {selectedMessage.sender_email})
                      </strong>
                      <span>
                        {new Date(selectedMessage.received_at).toLocaleString()}
                      </span>
                    </div>
                    <h3>{selectedMessage.subject}</h3>
                    <p>{selectedMessage.content}</p>
                  </article>
                )}
              </>
            )}

            {activeEntity === "comentarios" && (
              <>
                <div className="cms-editor-header">
                  <div className="cms-editor-heading">
                    <h2>Moderación de comentarios</h2>
                  </div>
                  <div className="cms-editor-actions">
                    <span className="cms-reading-stats">
                      {comments.length} comentarios
                    </span>
                    {selectedComment && (
                      <button
                        type="button"
                        onClick={(e) =>
                          handleDeleteComment(selectedComment.comment_id, e)
                        }
                        className="cms-btn-danger-sm"
                      >
                        Eliminar comentario
                      </button>
                    )}
                  </div>
                </div>

                {!selectedComment ? (
                  <div className="cms-explorer-empty">
                    No hay comentarios de visitantes para moderar.
                  </div>
                ) : (
                  <article className="cms-message-detail">
                    <div className="cms-message-detail-meta">
                      <strong>Autor: {selectedComment.author_name}</strong>
                      <span>
                        {new Date(selectedComment.created_at).toLocaleString()}
                      </span>
                    </div>
                    <h3>
                      Artículo:{" "}
                      {articleTitleMap[selectedComment.article_id] ||
                        selectedComment.article_id}
                    </h3>
                    <p>{selectedComment.content}</p>
                  </article>
                )}
              </>
            )}
          </div>
        </main>

        {/* COLUMNA DERECHA */}
        <section
          className={`cms-preview-column cms-preview-column--${previewTheme}`}
          aria-label="Vista previa en vivo"
        >
          <div className="cms-preview-header">
            <span className="cms-preview-label">Vista previa en vivo</span>
            <button
              type="button"
              onClick={() =>
                setPreviewTheme((prev) => (prev === "dark" ? "light" : "dark"))
              }
              className="cms-preview-theme-btn"
            >
              {previewTheme === "dark" ? "☀ Tema claro" : "🌙 Tema oscuro"}
            </button>
          </div>

          <div className="cms-preview-scroll">
            <div className="cms-preview-reader">
              {activeEntity === "blog" && (
                <>
                  <div className="cms-preview-meta">
                    <span
                      className={`cms-status-badge ${
                        articleForm.status === "PUBLICADO"
                          ? "cms-status-badge--published"
                          : "cms-status-badge--draft"
                      }`}
                    >
                      {articleForm.status}
                    </span>
                    <span>/{articleForm.slug || "slug-del-articulo"}</span>
                    {readingStats.readingMinutes > 0 && (
                      <span>· {readingStats.readingMinutes} min lectura</span>
                    )}
                  </div>

                  <h1 className="cms-preview-title">
                    {articleForm.title || "Título de tu artículo"}
                  </h1>

                  {renderedPreviewHtml ? (
                    <div
                      className="cms-preview-body"
                      dangerouslySetInnerHTML={{ __html: renderedPreviewHtml }}
                    />
                  ) : (
                    <p style={{ opacity: 0.6 }}>
                      Comienza a escribir en el editor central para ver cómo lucirá tu artículo publicado.
                    </p>
                  )}
                </>
              )}

              {activeEntity === "proyectos" && (
                <div className="cms-preview-card">
                  {projectForm.image_url && (
                    <img
                      src={projectForm.image_url}
                      alt={projectForm.title || "Vista previa del proyecto"}
                    />
                  )}
                  <h2 style={{ marginTop: 0 }}>
                    {projectForm.title || "Título del proyecto"}
                  </h2>
                  <p style={{ opacity: 0.85 }}>
                    {projectForm.description ||
                      "La descripción del proyecto aparecerá aquí."}
                  </p>
                  <div className="cms-preview-tags">
                    {(projectForm.tech_stack || "React, FastAPI")
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .map((tech, idx) => (
                        <span key={idx} className="cms-preview-tag">
                          {tech}
                        </span>
                      ))}
                  </div>
                  {(projectForm.repo_url || projectForm.demo_url) && (
                    <div className="cms-preview-tags" style={{ marginTop: "1rem" }}>
                      {projectForm.repo_url && (
                        <span className="cms-preview-tag">Repositorio ↗</span>
                      )}
                      {projectForm.demo_url && (
                        <span className="cms-preview-tag">Demo en vivo ↗</span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeEntity === "perfil" && (
                <div className="cms-preview-card">
                  {profileForm.avatar_url && (
                    <img
                      src={profileForm.avatar_url}
                      alt={profileForm.full_name || "Avatar"}
                      className="cms-preview-avatar"
                    />
                  )}
                  <h1
                    className="cms-preview-title"
                    style={{ marginBottom: "0.4rem" }}
                  >
                    {profileForm.full_name || "Tu Nombre"}
                  </h1>
                  <p
                    style={{
                      color: "#3b82f6",
                      fontWeight: 600,
                      marginBottom: "1rem",
                    }}
                  >
                    {profileForm.value_proposition || "Propuesta de valor"}
                  </p>
                  <p style={{ opacity: 0.9 }}>
                    {profileForm.bio || "Biografía profesional..."}
                  </p>
                  {profileForm.github && (
                    <p style={{ marginTop: "1rem" }}>
                      <a
                        href={profileForm.github}
                        target="_blank"
                        rel="noreferrer"
                      >
                        GitHub: {profileForm.github}
                      </a>
                    </p>
                  )}
                  {profileForm.skills.length > 0 && (
                    <div className="cms-preview-tags">
                      {profileForm.skills.map((skill, idx) => (
                        <span key={idx} className="cms-preview-tag">
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}
                  {profileForm.certificates.length > 0 && (
                    <div style={{ marginTop: "1.25rem" }}>
                      <strong>
                        Certificados ({profileForm.certificates.length})
                      </strong>
                      <ul style={{ paddingLeft: "1.2rem", marginTop: "0.5rem" }}>
                        {profileForm.certificates.map((c, idx) => (
                          <li key={idx}>
                            {c.title} — {c.issuer} ({c.year})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {activeEntity === "mensajes" && (
                <div className="cms-preview-card">
                  <h3 style={{ marginTop: 0 }}>Resumen de Bandeja</h3>
                  {selectedMessage ? (
                    <>
                      <p>
                        <strong>De:</strong> {selectedMessage.sender_name} (
                        {selectedMessage.sender_email})
                      </p>
                      <p>
                        <strong>Asunto:</strong> {selectedMessage.subject}
                      </p>
                      <p style={{ opacity: 0.8 }}>
                        {stripMarkdown(selectedMessage.content).slice(0, 240)}
                      </p>
                    </>
                  ) : (
                    <p style={{ opacity: 0.7 }}>
                      Selecciona un mensaje de la columna izquierda para inspeccionarlo.
                    </p>
                  )}
                </div>
              )}

              {activeEntity === "comentarios" && (
                <div className="cms-preview-card">
                  <h3 style={{ marginTop: 0 }}>Vista de Comentario</h3>
                  {selectedComment ? (
                    <>
                      <p>
                        <strong>Autor:</strong> {selectedComment.author_name}
                      </p>
                      <p>
                        <strong>Artículo:</strong>{" "}
                        {articleTitleMap[selectedComment.article_id] ||
                          selectedComment.article_id}
                      </p>
                      <p style={{ opacity: 0.85 }}>{selectedComment.content}</p>
                    </>
                  ) : (
                    <p style={{ opacity: 0.7 }}>
                      Selecciona un comentario para revisarlo o eliminarlo.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {notice.text && (
        <div className={`cms-notice cms-notice--${notice.type}`}>
          {notice.text}
        </div>
      )}
    </div>
  );
}
