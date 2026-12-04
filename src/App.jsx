import { useState, useEffect, useCallback, useMemo } from "react";
import { api } from "./services/api";
import { renderMarkdownToHtml, stripMarkdown } from "./utils/markdown";
import "./App.css";

function App() {
  const [profile, setProfile] = useState(null);
  const [projects, setProjects] = useState([]);
  const [articles, setArticles] = useState([]);

  // Lectura inmersiva de artículo + comentarios
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentForm, setCommentForm] = useState({ author_name: "", content: "" });
  const [commentStatus, setCommentStatus] = useState({ type: "", message: "" });
  const [postingComment, setPostingComment] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [formData, setFormData] = useState({
    sender_name: "",
    sender_email: "",
    subject: "",
    content: "",
  });
  const [formStatus, setFormStatus] = useState({ type: "", message: "" });
  const [sending, setSending] = useState(false);

  const cargarDatosIniciales = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profileData, projectsData, articlesData] = await Promise.all([
        api.getProfile(),
        api.getProjects(),
        api.getArticles(true),
      ]);
      setProfile(profileData);
      setProjects(projectsData);
      setArticles(articlesData);
    } catch {
      setError(
        "No pudimos conectar con el servidor en este momento. Intenta de nuevo en unos segundos."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [profileData, projectsData, articlesData] = await Promise.all([
          api.getProfile(),
          api.getProjects(),
          api.getArticles(true),
        ]);
        if (!cancelled) {
          setProfile(profileData);
          setProjects(projectsData);
          setArticles(articlesData);
          setError(null);
        }
      } catch {
        if (!cancelled) {
          setError(
            "No pudimos conectar con el servidor en este momento. Intenta de nuevo en unos segundos."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedArticle) return;
    let cancelled = false;
    (async () => {
      setCommentsLoading(true);
      try {
        const list = await api.getArticleComments(selectedArticle.article_id);
        if (!cancelled) {
          setComments(list);
        }
      } catch {
        if (!cancelled) {
          setComments([]);
        }
      } finally {
        if (!cancelled) {
          setCommentsLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedArticle]);

  const handleOpenArticle = (article) => {
    setSelectedArticle(article);
    setComments([]);
    setCommentStatus({ type: "", message: "" });
    setCommentForm({ author_name: "", content: "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const navigateToSection = (sectionId) => {
    if (selectedArticle) {
      setSelectedArticle(null);
      window.requestAnimationFrame(() => {
        const el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: "smooth" });
      });
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedArticle) return;
    setPostingComment(true);
    setCommentStatus({ type: "", message: "" });
    try {
      const created = await api.createArticleComment(
        selectedArticle.article_id,
        commentForm
      );
      setComments((prev) => [created, ...prev]);
      setCommentForm({ author_name: "", content: "" });
      setCommentStatus({
        type: "success",
        message: "¡Comentario publicado!",
      });
    } catch (err) {
      setCommentStatus({
        type: "error",
        message: err.message || "No se pudo publicar el comentario.",
      });
    } finally {
      setPostingComment(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    setFormStatus({ type: "", message: "" });

    try {
      await api.sendMessage(formData);
      setFormStatus({
        type: "success",
        message: "¡Mensaje enviado con éxito! Te responderé pronto.",
      });
      setFormData({ sender_name: "", sender_email: "", subject: "", content: "" });
    } catch (err) {
      setFormStatus({
        type: "error",
        message: `No se pudo enviar: ${err.message}`,
      });
    } finally {
      setSending(false);
    }
  };

  const selectedArticleHtml = useMemo(
    () => (selectedArticle ? renderMarkdownToHtml(selectedArticle.content) : ""),
    [selectedArticle]
  );

  const renderNavbar = () => (
    <header className="site-navbar">
      <div className="site-navbar-inner">
        <a
          href="#inicio"
          onClick={(e) => {
            e.preventDefault();
            navigateToSection("inicio");
          }}
          className="site-brand"
        >
          <span className="site-brand-dot" />
          <span>{profile?.full_name?.split(" ")[0] || "Portafolio"}</span>
        </a>

        <nav className="site-nav-links" aria-label="Navegación principal">
          <button type="button" onClick={() => navigateToSection("inicio")}>
            Inicio
          </button>
          <button type="button" onClick={() => navigateToSection("proyectos")}>
            Proyectos
          </button>
          <button type="button" onClick={() => navigateToSection("blog")}>
            Blog
          </button>
          <button
            type="button"
            onClick={() => navigateToSection("contacto")}
            className="site-nav-cta"
          >
            Contacto
          </button>
        </nav>
      </div>
    </header>
  );

  if (loading) {
    return (
      <div className="public-shell">
        <div className="container">
          <p className="loading-text">Cargando portafolio...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="public-shell">
        <div className="container">
          <div className="error-box">
            <h2>Problema de conexión</h2>
            <p>{error}</p>
            <button onClick={cargarDatosIniciales} className="btn-primary">
              Reintentar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 1. VISTA INMERSIVA DE LECTURA + COMENTARIOS
  if (selectedArticle) {
    return (
      <div className="public-shell">
        {renderNavbar()}
        <div className="container">
          <button
            onClick={() => setSelectedArticle(null)}
            className="link-btn back-btn"
          >
            ← Volver al portafolio
          </button>

          <article className="article-reader">
            <header className="article-header">
              <span className="article-date">
                Publicado el{" "}
                {new Date(
                  selectedArticle.published_at || selectedArticle.created_at
                ).toLocaleDateString()}
              </span>
              <h1>{selectedArticle.title}</h1>
            </header>

            <div
              className="article-body rich-content"
              dangerouslySetInnerHTML={{ __html: selectedArticleHtml }}
            />

            <section className="comments-section" aria-label="Comentarios">
              <h3 className="comments-heading">
                Comentarios ({comments.length})
              </h3>

              <form onSubmit={handleCommentSubmit} className="comment-form">
                <input
                  type="text"
                  placeholder="Tu nombre"
                  required
                  maxLength={100}
                  value={commentForm.author_name}
                  onChange={(e) =>
                    setCommentForm({ ...commentForm, author_name: e.target.value })
                  }
                />
                <textarea
                  rows="3"
                  placeholder="Escribe tu opinión o pregunta sobre este artículo..."
                  required
                  maxLength={2000}
                  value={commentForm.content}
                  onChange={(e) =>
                    setCommentForm({ ...commentForm, content: e.target.value })
                  }
                />
                <button
                  type="submit"
                  disabled={postingComment}
                  className="btn-primary"
                >
                  {postingComment ? "Publicando..." : "Publicar comentario"}
                </button>
                {commentStatus.message && (
                  <p className={`status-msg ${commentStatus.type}`}>
                    {commentStatus.message}
                  </p>
                )}
              </form>

              {commentsLoading ? (
                <p className="visitor-empty">Cargando comentarios...</p>
              ) : comments.length === 0 ? (
                <p className="visitor-empty">
                  Sé la primera persona en dejar un comentario.
                </p>
              ) : (
                <div className="comments-list">
                  {comments.map((comment) => (
                    <article key={comment.comment_id} className="comment-card">
                      <div className="comment-meta">
                        <strong>{comment.author_name}</strong>
                        <span>
                          {new Date(comment.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p>{comment.content}</p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </article>
        </div>
      </div>
    );
  }

  // 2. VISTA PRINCIPAL DEL SITIO
  return (
    <div className="public-shell">
      {renderNavbar()}

      <div className="container">
        {/* SECCIÓN 1: HERO PROTAGONISTA Y PERFIL ENRIQUECIDO */}
        {profile && (
          <header id="inicio" className="hero-section">
            {profile.avatar_url && (
              <div className="hero-avatar-wrap">
                <div className="hero-avatar-ring">
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name}
                    className="hero-avatar"
                  />
                </div>
              </div>
            )}

            <h1>{profile.full_name}</h1>
            <h2 className="subtitle">{profile.value_proposition}</h2>
            <p className="bio">{profile.bio}</p>

            <div className="hero-actions">
              <button
                type="button"
                onClick={() => navigateToSection("contacto")}
                className="btn-primary"
              >
                Hablemos
              </button>
              {profile.social_links?.github && (
                <a
                  href={profile.social_links.github}
                  target="_blank"
                  rel="noreferrer"
                  className="link-btn"
                >
                  Ver GitHub ↗
                </a>
              )}
            </div>

            {profile.skills?.length > 0 && (
              <div className="skills-block">
                <h3 className="subsection-title">Lenguajes y Tecnologías</h3>
                <div className="skills-list">
                  {profile.skills.map((skill, idx) => (
                    <span key={idx} className="skill-badge">
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {profile.certificates?.length > 0 && (
              <div className="certificates-block">
                <h3 className="subsection-title">Certificados y Logros</h3>
                <div className="certificates-grid">
                  {profile.certificates.map((cert, idx) => (
                    <article key={idx} className="certificate-card">
                      <div className="certificate-top">
                        <h4>{cert.title}</h4>
                        <span className="certificate-year">{cert.year}</span>
                      </div>
                      <p className="certificate-issuer">{cert.issuer}</p>
                      {cert.url && (
                        <a
                          href={cert.url}
                          target="_blank"
                          rel="noreferrer"
                          className="certificate-link"
                        >
                          Ver credencial ↗
                        </a>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            )}
          </header>
        )}

        <hr className="section-divider" />

        {/* SECCIÓN 2: PORTAFOLIO */}
        <section id="proyectos" className="projects-section">
          <div className="section-header">
            <span className="section-eyebrow">Portafolio</span>
            <h3>Proyectos Destacados</h3>
          </div>

          {projects.length === 0 ? (
            <p className="visitor-empty">Aún no hay proyectos publicados.</p>
          ) : (
            <div className="projects-grid">
              {projects.map((proj) => (
                <article key={proj.project_id} className="project-card">
                  {proj.image_url && (
                    <img
                      src={proj.image_url}
                      alt={proj.title}
                      className="project-cover"
                      loading="lazy"
                    />
                  )}
                  <h4>{proj.title}</h4>
                  <p>{proj.description}</p>
                  <div className="tags">
                    {proj.tech_stack.map((tech, index) => (
                      <span key={index} className="tag">
                        {tech}
                      </span>
                    ))}
                  </div>
                  {(proj.repo_url || proj.demo_url) && (
                    <div className="project-links">
                      {proj.repo_url && (
                        <a
                          href={proj.repo_url}
                          target="_blank"
                          rel="noreferrer"
                          className="project-link-btn"
                        >
                          Repositorio ↗
                        </a>
                      )}
                      {proj.demo_url && (
                        <a
                          href={proj.demo_url}
                          target="_blank"
                          rel="noreferrer"
                          className="project-link-btn project-link-btn--primary"
                        >
                          Demo en vivo ↗
                        </a>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        <hr className="section-divider" />

        {/* SECCIÓN 3: BLOG / ARTÍCULOS */}
        <section id="blog" className="blog-section">
          <div className="section-header">
            <span className="section-eyebrow">Publicaciones</span>
            <h3>Artículos y Notas Técnicas</h3>
          </div>

          {articles.length === 0 ? (
            <p className="visitor-empty">Aún no hay artículos disponibles.</p>
          ) : (
            <div className="articles-list">
              {articles.map((art) => (
                <article
                  key={art.article_id}
                  className="article-card"
                  onClick={() => handleOpenArticle(art)}
                >
                  <div className="article-meta">
                    <span className="article-date">
                      {new Date(
                        art.published_at || art.created_at
                      ).toLocaleDateString()}
                    </span>
                    <span className="read-more">Leer artículo →</span>
                  </div>
                  <h4>{art.title}</h4>
                  <p className="article-excerpt">
                    {stripMarkdown(art.content).substring(0, 155)}...
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <hr className="section-divider" />

        {/* SECCIÓN 4: FORMULARIO DE CONTACTO */}
        <section id="contacto" className="contact-section">
          <div className="section-header">
            <span className="section-eyebrow">Contacto</span>
            <h3>Contáctame</h3>
          </div>

          <form onSubmit={handleSubmit} className="contact-form">
            <input
              type="text"
              placeholder="Tu nombre"
              required
              value={formData.sender_name}
              onChange={(e) =>
                setFormData({ ...formData, sender_name: e.target.value })
              }
            />
            <input
              type="email"
              placeholder="Tu correo electrónico"
              required
              value={formData.sender_email}
              onChange={(e) =>
                setFormData({ ...formData, sender_email: e.target.value })
              }
            />
            <input
              type="text"
              placeholder="Asunto"
              required
              value={formData.subject}
              onChange={(e) =>
                setFormData({ ...formData, subject: e.target.value })
              }
            />
            <textarea
              placeholder="Escribe tu mensaje aquí..."
              rows="4"
              required
              value={formData.content}
              onChange={(e) =>
                setFormData({ ...formData, content: e.target.value })
              }
            />
            <button type="submit" disabled={sending} className="btn-primary">
              {sending ? "Enviando..." : "Enviar mensaje"}
            </button>
          </form>

          {formStatus.message && (
            <p className={`status-msg ${formStatus.type}`}>
              {formStatus.message}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

export default App;
