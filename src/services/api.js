const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";
const TOKEN_STORAGE_KEY = "cms_token";
const TOKEN_EXP_STORAGE_KEY = "cms_token_exp";

const getAuthHeaders = () => {
  const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
  const exp = Number(sessionStorage.getItem(TOKEN_EXP_STORAGE_KEY) || "0");
  if (!token || (exp && Date.now() >= exp)) {
    return {};
  }
  return { Authorization: `Bearer ${token}` };
};

const parseError = async (response, fallbackMessage) => {
  let detail = fallbackMessage;
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") {
      detail = data.detail;
    } else if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
      detail = data.detail[0].msg;
    }
  } catch {
    // Respuesta sin cuerpo JSON válido
  }
  const error = new Error(detail);
  error.status = response.status;
  return error;
};

export const api = {
  login: async (username, password) => {
    const response = await fetch(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (!response.ok) {
      throw await parseError(response, "Credenciales inválidas");
    }
    return response.json();
  },

  uploadImage: async (file) => {
    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(`${API_URL}/upload`, {
      method: "POST",
      headers: {
        ...getAuthHeaders(),
      },
      body: formData,
    });
    if (!response.ok) throw await parseError(response, "No se pudo subir la imagen");
    return response.json();
  },

  getProfile: async () => {
    const response = await fetch(`${API_URL}/profile`);
    if (!response.ok) throw await parseError(response, "No se pudo cargar el perfil");
    return response.json();
  },

  updateProfile: async (profileData) => {
    const response = await fetch(`${API_URL}/profile`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify(profileData),
    });
    if (!response.ok) throw await parseError(response, "Error al actualizar el perfil");
    return response.json();
  },

  getProjects: async () => {
    const response = await fetch(`${API_URL}/projects`);
    if (!response.ok) throw await parseError(response, "No se pudieron cargar los proyectos");
    return response.json();
  },

  createProject: async (projectData) => {
    const response = await fetch(`${API_URL}/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify(projectData),
    });
    if (!response.ok) throw await parseError(response, "Error al guardar el proyecto");
    return response.json();
  },

  updateProject: async (projectId, projectData) => {
    const response = await fetch(`${API_URL}/projects/${projectId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify(projectData),
    });
    if (!response.ok) throw await parseError(response, "Error al actualizar el proyecto");
    return response.json();
  },

  deleteProject: async (projectId) => {
    const response = await fetch(`${API_URL}/projects/${projectId}`, {
      method: "DELETE",
      headers: {
        ...getAuthHeaders(),
      },
    });
    if (!response.ok) throw await parseError(response, "No se pudo eliminar el proyecto");
  },

  getArticles: async (onlyPublished = false) => {
    const url = onlyPublished
      ? `${API_URL}/articles?only_published=true`
      : `${API_URL}/articles`;
    const response = await fetch(url);
    if (!response.ok) throw await parseError(response, "No se pudieron cargar los artículos");
    return response.json();
  },

  createArticle: async (articleData) => {
    const response = await fetch(`${API_URL}/articles`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify(articleData),
    });
    if (!response.ok) throw await parseError(response, "Error al crear el artículo");
    return response.json();
  },

  updateArticle: async (articleId, articleData) => {
    const response = await fetch(`${API_URL}/articles/${articleId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify(articleData),
    });
    if (!response.ok) throw await parseError(response, "Error al actualizar el artículo");
    return response.json();
  },

  deleteArticle: async (articleId) => {
    const response = await fetch(`${API_URL}/articles/${articleId}`, {
      method: "DELETE",
      headers: {
        ...getAuthHeaders(),
      },
    });
    if (!response.ok) throw await parseError(response, "No se pudo eliminar el artículo");
  },

  getArticleComments: async (articleId) => {
    const response = await fetch(`${API_URL}/articles/${articleId}/comments`);
    if (!response.ok) throw await parseError(response, "No se pudieron cargar los comentarios");
    return response.json();
  },

  createArticleComment: async (articleId, commentData) => {
    const response = await fetch(`${API_URL}/articles/${articleId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(commentData),
    });
    if (!response.ok) throw await parseError(response, "No se pudo publicar el comentario");
    return response.json();
  },

  getAllComments: async () => {
    const response = await fetch(`${API_URL}/comments`, {
      headers: {
        ...getAuthHeaders(),
      },
    });
    if (!response.ok) throw await parseError(response, "No se pudieron cargar los comentarios");
    return response.json();
  },

  deleteComment: async (commentId) => {
    const response = await fetch(`${API_URL}/comments/${commentId}`, {
      method: "DELETE",
      headers: {
        ...getAuthHeaders(),
      },
    });
    if (!response.ok) throw await parseError(response, "No se pudo eliminar el comentario");
  },

  sendMessage: async (messageData) => {
    const response = await fetch(`${API_URL}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(messageData),
    });
    if (!response.ok) throw await parseError(response, "Revisa los datos del formulario");
    return response.json();
  },

  getMessages: async () => {
    const response = await fetch(`${API_URL}/messages`, {
      headers: {
        ...getAuthHeaders(),
      },
    });
    if (!response.ok) throw await parseError(response, "No se pudieron cargar los mensajes");
    return response.json();
  },

  deleteMessage: async (messageId) => {
    const response = await fetch(`${API_URL}/messages/${messageId}`, {
      method: "DELETE",
      headers: {
        ...getAuthHeaders(),
      },
    });
    if (!response.ok) throw await parseError(response, "No se pudo eliminar el mensaje");
  },
};
