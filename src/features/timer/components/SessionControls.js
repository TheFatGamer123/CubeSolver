// Compact session picker + new/rename/delete actions for the Timer bottom row.
import { blurOnPointer } from '../util.js';

const DELETE_ARM_MS = 2600;

export class SessionControls {
  constructor(container, handlers = {}) {
    this.container = container;
    this.onSelect = handlers.onSelect || (() => {});
    this.onCreate = handlers.onCreate || (() => {});
    this.onRename = handlers.onRename || (() => {});
    this.onDelete = handlers.onDelete || (() => {});
    this._sessions = [];
    this._activeId = '';
    this._signature = '';
    this._renaming = false;
    this._armed = false;
    this._armTimer = 0;

    this.container.innerHTML = `<div class="timer-session-controls">
      <span class="timer-session-label" aria-hidden="true">Session</span>
      <label class="sr-only" for="timer-session-select">Timer session</label>
      <select id="timer-session-select" class="timer-session-select" data-session-select aria-label="Timer session"></select>
      <input class="timer-session-rename" data-session-rename type="text" maxlength="60" placeholder="Session name" aria-label="Session name" hidden />
      <button class="timer-mini-btn" data-session-new type="button" data-tooltip="Start a new empty session">+ New</button>
      <button class="timer-mini-btn" data-session-rename-btn type="button" data-tooltip="Rename the current session">Rename</button>
      <span class="timer-mini-tip-wrap" data-session-delete-wrap>
        <button class="timer-mini-btn timer-mini-danger" data-session-delete type="button" data-tooltip="Delete the current session">Delete</button>
      </span>
    </div>`;

    this.selectEl = this.container.querySelector('[data-session-select]');
    this.renameInput = this.container.querySelector('[data-session-rename]');
    this.newBtn = this.container.querySelector('[data-session-new]');
    this.renameBtn = this.container.querySelector('[data-session-rename-btn]');
    this.deleteWrap = this.container.querySelector('[data-session-delete-wrap]');
    this.deleteBtn = this.container.querySelector('[data-session-delete]');
    this._bind();
  }

  _bind() {
    this.selectEl.addEventListener('change', () => {
      const id = this.selectEl.value;
      blurOnPointer({ detail: 1 }, this.selectEl);
      if (id && id !== this._activeId) this.onSelect(id);
    });
    this.newBtn.addEventListener('click', (e) => {
      blurOnPointer(e, this.newBtn);
      this._cancelRename();
      this._disarm();
      this.onCreate();
    });
    this.renameBtn.addEventListener('click', (e) => {
      blurOnPointer(e, this.renameBtn);
      this._beginRename();
    });
    this.deleteBtn.addEventListener('click', (e) => {
      blurOnPointer(e, this.deleteBtn);
      if (this._sessions.length <= 1) return;
      if (!this._armed) {
        this._armed = true;
        this.deleteBtn.textContent = 'Confirm?';
        this.deleteBtn.dataset.tooltip = 'Click again to delete this session';
        this.deleteBtn.classList.add('is-armed');
        this._armTimer = setTimeout(() => this._disarm(), DELETE_ARM_MS);
        return;
      }
      const id = this._activeId;
      this._disarm();
      if (id) this.onDelete(id);
    });
    this.renameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._commitRename();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this._cancelRename();
      }
    });
    this.renameInput.addEventListener('blur', () => {
      if (this._renaming) this._commitRename();
    });
  }

  _beginRename() {
    const current = this._sessions.find((s) => s.id === this._activeId);
    if (!current) return;
    this._renaming = true;
    this.selectEl.hidden = true;
    this.renameBtn.hidden = true;
    this.newBtn.disabled = true;
    this.renameInput.hidden = false;
    this.renameInput.value = current.name;
    this.renameInput.focus();
    this.renameInput.select();
  }

  _commitRename() {
    if (!this._renaming) return;
    const id = this._activeId;
    const name = this.renameInput.value.trim();
    this._exitRename();
    if (name && id) this.onRename(id, name);
  }

  _cancelRename() {
    if (!this._renaming) return;
    this._exitRename();
  }

  _exitRename() {
    this._renaming = false;
    this.renameInput.hidden = true;
    this.selectEl.hidden = false;
    this.renameBtn.hidden = false;
    this.newBtn.disabled = false;
  }

  _disarm() {
    if (this._armTimer) clearTimeout(this._armTimer);
    this._armTimer = 0;
    this._armed = false;
    this.deleteBtn.textContent = 'Delete';
    this.deleteBtn.dataset.tooltip = 'Delete the current session';
    this.deleteBtn.classList.remove('is-armed');
  }

  update(sessions, activeId) {
    const list = Array.isArray(sessions) ? sessions : [];
    const active = activeId || '';
    if (this._armed) this._disarm();
    if (this._renaming && active !== this._activeId) this._cancelRename();
    this._sessions = list;
    this._activeId = active;
    const signature = `${active}\u0001${list.map((s) => `${s.id}\u0000${s.name}`).join('\u0001')}`;
    if (signature !== this._signature) {
      this._signature = signature;
      this.selectEl.replaceChildren();
      for (const session of list) {
        const option = document.createElement('option');
        option.value = session.id;
        option.textContent = session.name;
        this.selectEl.appendChild(option);
      }
      this.selectEl.value = active;
    }
    // A disabled button does not receive hover events, so the wrapper carries
    // the "why is Delete unavailable" tooltip whenever only one session exists.
    const locked = list.length <= 1;
    this.deleteBtn.disabled = locked;
    if (this.deleteWrap) {
      this.deleteWrap.classList.toggle('is-disabled', locked);
      if (locked) {
        this.deleteWrap.dataset.tooltip = "Can't delete — CubeSolver keeps at least one session";
        this.deleteWrap.setAttribute('tabindex', '0');
      } else {
        this.deleteWrap.removeAttribute('data-tooltip');
        this.deleteWrap.removeAttribute('tabindex');
      }
    }
  }

  destroy() {
    this._disarm();
    this.container.innerHTML = '';
  }
}
