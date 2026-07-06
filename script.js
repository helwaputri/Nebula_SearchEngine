const categories = [
  "Artificial Intelligence",
  "Machine Learning",
  "Data Science",
  "Web Development",
  "Cyber Security",
  "Database",
  "Cloud Computing",
  "Internet of Things",
  "Mobile Development",
  "UI/UX Design"
];

const stopWords = new Set([
  "adalah", "dan", "yang", "untuk", "dengan", "pada", "dari", "ke", "di", "atau",
  "ini", "itu", "dalam", "serta", "akan", "sebagai", "sangat", "lebih", "sudah",
  "oleh", "karena", "agar", "bisa", "maupun", "jika", "ketika", "maka", "satu",
  "dua", "tiga", "empat", "lima", "bagi", "para", "terhadap", "tanpa", "selain"
]);

const historyStorageKey = "nebula-search-history";
const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const categoryFilter = document.getElementById("categoryFilter");
const categoryChips = document.getElementById("categoryChips");
const resultsContainer = document.getElementById("resultsContainer");
const resultsSummary = document.getElementById("resultsSummary");
const totalDocuments = document.getElementById("totalDocuments");
const resultCount = document.getElementById("resultCount");
const queryTermCount = document.getElementById("queryTermCount");
const searchTime = document.getElementById("searchTime");
const resetButton = document.getElementById("resetButton");
const themeToggle = document.getElementById("themeToggle");
const suggestionsList = document.getElementById("suggestionsList");
const searchHistoryList = document.getElementById("searchHistoryList");
const clearHistoryButton = document.getElementById("clearHistoryButton");

function initCategoryOptions() {
  categoryFilter.innerHTML = [
    '<option value="all">Semua kategori</option>',
    ...categories.map((category) => `<option value="${category}">${category}</option>`)
  ].join("");
}

function initCategoryChips() {
  if (!categoryChips) {
    return;
  }

  categoryChips.innerHTML = categories
    .map((category) => `<button class="chip-btn" type="button" data-category="${category}">${category}</button>`)
    .join("");
}

function syncChipState(selectedCategory) {
  document.querySelectorAll(".chip-btn").forEach((button) => {
    button.classList.toggle("active", button.dataset.category === selectedCategory);
  });
}

function caseFolding(text) {
  return String(text).toLowerCase();
}

function tokenize(text) {
  const normalizedText = caseFolding(text);
  return normalizedText.match(/[a-z0-9]+/g) || [];
}

function removeStopwords(tokens) {
  return tokens.filter((token) => !stopWords.has(token));
}

function stem(token) {
  let result = token;

  const suffixes = ["kan", "an", "nya", "i", "lah", "kah"];
  for (const suffix of suffixes) {
    if (result.endsWith(suffix) && result.length > suffix.length + 3) {
      result = result.slice(0, -suffix.length);
      break;
    }
  }

  const prefixes = ["meng", "men", "mem", "me", "peng", "pen", "pem", "pe", "se", "ter", "ber", "be", "di", "ke"];
  for (const prefix of prefixes) {
    if (result.startsWith(prefix) && result.length > prefix.length + 3) {
      result = result.slice(prefix.length);
      break;
    }
  }

  return result;
}

function getProcessedTokens(text) {
  return removeStopwords(tokenize(caseFolding(text))).map(stem);
}

function buildVocabulary(documents) {
  const vocabulary = new Set();

  documents.forEach((documentItem) => {
    const processedTokens = getProcessedTokens(`${documentItem.title} ${documentItem.content}`);
    processedTokens.forEach((token) => vocabulary.add(token));
  });

  return Array.from(vocabulary).sort();
}

function calculateTF(tokens) {
  const tf = new Map();

  tokens.forEach((token) => {
    tf.set(token, (tf.get(token) || 0) + 1);
  });

  return tf;
}

function calculateDF(vocabulary, documents) {
  const df = new Map();

  vocabulary.forEach((term) => {
    let count = 0;
    documents.forEach((documentItem) => {
      const tokens = getProcessedTokens(`${documentItem.title} ${documentItem.content}`);
      if (tokens.includes(term)) {
        count += 1;
      }
    });
    df.set(term, count);
  });

  return df;
}

function calculateIDF(documentCount, df) {
  const idf = new Map();

  df.forEach((value, term) => {
    idf.set(term, Math.log10((documentCount + 1) / (value + 1)) + 1);
  });

  return idf;
}

function calculateTFIDF(documents, vocabulary, idf) {
  return documents.map((documentItem) => {
    const tokens = getProcessedTokens(`${documentItem.title} ${documentItem.content}`);
    const tf = calculateTF(tokens);
    const vector = {};

    vocabulary.forEach((term) => {
      vector[term] = (tf.get(term) || 0) * (idf.get(term) || 0);
    });

    return { ...documentItem, tfidfVector: vector, processedTokens: tokens };
  });
}

function buildQueryVector(query, vocabulary, idf) {
  const tokens = getProcessedTokens(query);
  const tf = calculateTF(tokens);
  const vector = {};

  vocabulary.forEach((term) => {
    vector[term] = (tf.get(term) || 0) * (idf.get(term) || 0);
  });

  return { vector, tokens };
}

function calculateCosineSimilarity(documentVector, queryVector) {
  const documentTerms = Object.keys(documentVector);
  const queryTerms = Object.keys(queryVector);
  const sharedTerms = documentTerms.filter((term) => queryTerms.includes(term));

  if (!sharedTerms.length) {
    return 0;
  }

  const dotProduct = sharedTerms.reduce((sum, term) => sum + documentVector[term] * queryVector[term], 0);
  const documentMagnitude = Math.sqrt(documentTerms.reduce((sum, term) => sum + documentVector[term] ** 2, 0));
  const queryMagnitude = Math.sqrt(queryTerms.reduce((sum, term) => sum + queryVector[term] ** 2, 0));

  if (!documentMagnitude || !queryMagnitude) {
    return 0;
  }

  return dotProduct / (documentMagnitude * queryMagnitude);
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlightText(text, queryTerms) {
  const safeText = escapeHtml(String(text ?? ""));
  if (!queryTerms.length) {
    return safeText;
  }

  const escapedTerms = queryTerms
    .map((term) => escapeRegExp(term))
    .filter(Boolean)
    .sort((left, right) => right.length - left.length);

  if (!escapedTerms.length) {
    return safeText;
  }

  const pattern = new RegExp(`(${escapedTerms.join("|")})`, "gi");
  return safeText.replace(pattern, "<mark>$1</mark>");
}

function getSearchHistory() {
  try {
    return JSON.parse(localStorage.getItem(historyStorageKey) || "[]");
  } catch (error) {
    return [];
  }
}

function saveSearchHistory(query, category) {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return;
  }

  const history = getSearchHistory();
  const nextEntry = {
    query: trimmedQuery,
    category,
    timestamp: Date.now()
  };

  const filteredHistory = history.filter((entry) => !(entry.query === trimmedQuery && entry.category === category));
  filteredHistory.unshift(nextEntry);
  const limitedHistory = filteredHistory.slice(0, 8);
  localStorage.setItem(historyStorageKey, JSON.stringify(limitedHistory));
  renderSearchHistory();
}

function renderSearchHistory() {
  const history = getSearchHistory();
  if (!history.length) {
    searchHistoryList.innerHTML = '<li class="history-empty">Belum ada pencarian.</li>';
    return;
  }

  searchHistoryList.innerHTML = history
    .map(
      (entry) => `
        <li class="history-item">
          <button type="button" data-query="${escapeHtml(entry.query)}" data-category="${escapeHtml(entry.category)}">
            ${escapeHtml(entry.query)}
            <span>${escapeHtml(entry.category)}</span>
          </button>
        </li>
      `
    )
    .join("");
}

function clearSearchHistory() {
  localStorage.removeItem(historyStorageKey);
  renderSearchHistory();
}

function getSuggestions(query, documents) {
  const normalizedQuery = caseFolding(query);
  if (normalizedQuery.length < 2) {
    return [];
  }

  const suggestions = documents
    .filter((item) => {
      const haystack = `${item.title} ${item.category} ${item.content}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    })
    .map((item) => ({
      value: item.title,
      label: item.title,
      category: item.category
    }))
    .slice(0, 5);

  return suggestions;
}

function renderSuggestions(query) {
  const selectedCategory = categoryFilter.value;
  const documents = documentDataset.filter((item) => selectedCategory === "all" || item.category === selectedCategory);
  const suggestions = getSuggestions(query, documents);

  if (!suggestions.length) {
    suggestionsList.innerHTML = "";
    suggestionsList.hidden = true;
    return;
  }

  suggestionsList.innerHTML = suggestions
    .map(
      (suggestion) => `
        <li>
          <button class="suggestion-btn" type="button" data-value="${escapeHtml(suggestion.value)}">
            ${escapeHtml(suggestion.label)}
          </button>
        </li>
      `
    )
    .join("");
  suggestionsList.hidden = false;
}

function hideSuggestions() {
  suggestionsList.innerHTML = "";
  suggestionsList.hidden = true;
}

function getFilteredDocuments() {
  const query = searchInput.value.trim();
  const selectedCategory = categoryFilter.value;
  const startTime = performance.now();

  const categoryDocuments = documentDataset.filter((item) => {
    return selectedCategory === "all" || item.category === selectedCategory;
  });

  const vocabulary = buildVocabulary(categoryDocuments);
  const df = calculateDF(vocabulary, categoryDocuments);
  const idf = calculateIDF(categoryDocuments.length, df);
  const tfidfDocuments = calculateTFIDF(categoryDocuments, vocabulary, idf);
  const queryData = buildQueryVector(query, vocabulary, idf);
  const queryTokens = queryData.tokens;
  const normalizedQuery = query.toLowerCase();

  const scoredDocuments = tfidfDocuments.map((item) => {
    const titleTokens = getProcessedTokens(item.title);
    const contentTokens = getProcessedTokens(item.content);
    const titleOverlap = queryTokens.filter((token) => titleTokens.includes(token)).length;
    const contentOverlap = queryTokens.filter((token) => contentTokens.includes(token)).length;
    const score = calculateCosineSimilarity(item.tfidfVector, queryData.vector);
    const boostedScore = score + titleOverlap * 0.2 + contentOverlap * 0.05;
    const searchableText = `${item.title} ${item.content} ${item.category}`.toLowerCase();
    const hasMatch = !query || searchableText.includes(normalizedQuery) || boostedScore > 0;

    return {
      ...item,
      titleOverlap,
      contentOverlap,
      overlap: titleOverlap + contentOverlap,
      score: Number(boostedScore.toFixed(6)),
      hasMatch
    };
  });

  const filteredDocuments = scoredDocuments
    .filter((item) => {
      if (!query) {
        return true;
      }

      return item.hasMatch;
    })
    .sort((left, right) => right.score - left.score || right.overlap - left.overlap);

  const elapsed = performance.now() - startTime;
  searchTime.textContent = `${(elapsed / 1000).toFixed(3)} s`;
  queryTermCount.textContent = queryTokens.length;
  return { filteredDocuments, queryTokens, elapsed };
}

function renderResults() {
  const { filteredDocuments, queryTokens } = getFilteredDocuments();
  totalDocuments.textContent = documentDataset.length;
  resultCount.textContent = filteredDocuments.length;
  queryTermCount.textContent = queryTokens.length;

  if (!filteredDocuments.length) {
    resultsSummary.textContent = "Tidak ada dokumen yang sesuai dengan pencarian saat ini.";
    resultsContainer.innerHTML = `
      <div class="empty-state">
        <strong>Tidak ada hasil.</strong>
        <p>Coba gunakan kata kunci lain, ubah kategori, atau mulai pencarian baru.</p>
      </div>
    `;
    return;
  }

  resultsSummary.textContent = `Menampilkan ${filteredDocuments.length} dokumen yang relevan berdasarkan TF-IDF dan Cosine Similarity.`;
  resultsContainer.innerHTML = filteredDocuments
    .map((item) => {
      const summary = item.content.length > 180 ? `${item.content.slice(0, 180).trim()}...` : item.content;
      return `
        <article class="result-card">
          <div class="result-card-top">
            <span class="badge">${escapeHtml(item.category)}</span>
            <span class="score-pill">Similarity: ${item.score.toFixed(4)}</span>
          </div>
          <h3>${highlightText(item.title, queryTokens)}</h3>
          <p class="result-meta">Kategori: ${escapeHtml(item.category)}</p>
          <p class="result-summary">${highlightText(summary, queryTokens)}</p>
        </article>
      `;
    })
    .join("");
}

function setTheme(theme) {
  document.body.dataset.theme = theme;
  localStorage.setItem("nebula-theme", theme);
  themeToggle.textContent = theme === "dark" ? "Light Mode" : "Dark Mode";
}

function handleChipSelection(event) {
  const chip = event.target.closest(".chip-btn");
  if (!chip) return;

  const selectedCategory = chip.dataset.category;
  categoryFilter.value = selectedCategory;
  searchInput.value = selectedCategory;
  syncChipState(selectedCategory);
  saveSearchHistory(searchInput.value, selectedCategory);
  renderResults();
  hideSuggestions();
}

function performSearch() {
  const query = searchInput.value.trim();
  const selectedCategory = categoryFilter.value;
  saveSearchHistory(query, selectedCategory);
  renderResults();
  hideSuggestions();
}

function init() {
  initCategoryOptions();
  initCategoryChips();
  renderSearchHistory();
  const savedTheme = localStorage.getItem("nebula-theme") || "light";
  setTheme(savedTheme);
  renderResults();

  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    performSearch();
  });

  searchInput.addEventListener("input", () => {
    const query = searchInput.value.trim();
    renderResults();
    if (query.length >= 2) {
      renderSuggestions(query);
    } else {
      hideSuggestions();
    }
  });

  searchInput.addEventListener("focus", () => {
    const query = searchInput.value.trim();
    if (query.length >= 2) {
      renderSuggestions(query);
    }
  });

  searchInput.addEventListener("blur", () => {
    window.setTimeout(hideSuggestions, 150);
  });

  categoryFilter.addEventListener("change", () => {
    syncChipState(categoryFilter.value);
    renderResults();
    hideSuggestions();
  });

  resetButton.addEventListener("click", () => {
    searchInput.value = "";
    categoryFilter.value = "all";
    syncChipState("all");
    renderResults();
    hideSuggestions();
    searchInput.focus();
  });

  if (categoryChips) {
    categoryChips.addEventListener("click", handleChipSelection);
  }

  suggestionsList.addEventListener("click", (event) => {
    const button = event.target.closest(".suggestion-btn");
    if (!button) return;

    searchInput.value = button.dataset.value;
    performSearch();
  });

  searchHistoryList.addEventListener("click", (event) => {
    const button = event.target.closest(".history-item button");
    if (!button) return;

    searchInput.value = button.dataset.query;
    categoryFilter.value = button.dataset.category || "all";
    syncChipState(categoryFilter.value);
    renderResults();
    hideSuggestions();
  });

  clearHistoryButton.addEventListener("click", clearSearchHistory);

  themeToggle.addEventListener("click", () => {
    const nextTheme = document.body.dataset.theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
  });
}

document.addEventListener("DOMContentLoaded", init);
