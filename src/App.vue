<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
</script>

<template>
  <div class="shell">
    <header class="topbar">
      <RouterLink to="/" class="brand">
        <span class="brand-mark">▣</span>
        <span class="brand-name">playground</span>
      </RouterLink>
      <nav class="nav">
        <RouterLink to="/copilot-json">Copilot JSON</RouterLink>
      </nav>
    </header>
    <main class="main">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.shell {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.topbar {
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 0 20px;
  height: 48px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-raised);
  flex-shrink: 0;
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
  font-weight: 600;
}

.brand:hover {
  text-decoration: none;
}

.brand-mark {
  color: var(--accent);
}

.brand-name {
  font-family: ui-monospace, monospace;
}

.nav {
  display: flex;
  gap: 16px;
  font-size: 13px;
}

.nav a {
  color: var(--text-dim);
}

.nav a.router-link-active {
  color: var(--text);
}

.main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
</style>
