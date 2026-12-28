<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { Edit, Key, Plus, Refresh, Search } from '@element-plus/icons-vue';
import { createUser, getUsers, resetPassword, updateUser } from '@/api/auth';
import type { UserDTO } from '@/api/types';
import { useAuthStore } from '@/store/auth';
import { validateForm } from '@/utils/common';
import { formatDateTime } from '@/utils/format';

/** 用户管理（仅系统管理员）：用户列表、新建、编辑、启用 / 停用、重置密码 */
const auth = useAuthStore();

const list = ref<UserDTO[]>([]);
/** 输入框内容 */
const keywordInput = ref('');
/** 已生效的搜索关键字 */
const keyword = ref('');
const loading = ref(false);

async function load(): Promise<void> {
  loading.value = true;
  try {
    list.value = await getUsers(keyword.value || undefined);
  } catch {
    list.value = [];
  } finally {
    loading.value = false;
  }
}

function search(): void {
  keyword.value = keywordInput.value.trim();
  void load();
}

/** 修改的是自己时，同步刷新右上角的当前用户信息 */
function refreshMeIfNeeded(userId: string): void {
  if (auth.user && auth.user.id === userId) void auth.loadMe(true);
}

// ---------------------------------------------------------------------------
// 新建
// ---------------------------------------------------------------------------

const createDialog = ref(false);
const creating = ref(false);
const createFormRef = ref<FormInstance>();
const createForm = reactive({ username: '', displayName: '', email: '', password: '', systemAdmin: false });

const createRules: FormRules<typeof createForm> = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { max: 50, message: '用户名不能超过 50 个字符', trigger: 'blur' },
    { pattern: /^\S+$/, message: '用户名不能包含空格', trigger: 'blur' },
  ],
  displayName: [
    { required: true, message: '请输入显示名', trigger: 'blur' },
    { max: 50, message: '显示名不能超过 50 个字符', trigger: 'blur' },
  ],
  email: [
    { type: 'email', message: '邮箱格式不正确', trigger: 'blur' },
    { max: 100, message: '邮箱不能超过 100 个字符', trigger: 'blur' },
  ],
  password: [{ required: true, message: '请输入初始密码', trigger: 'blur' }, { min: 6, max: 72, message: '密码长度须为 6 ~ 72 位', trigger: 'blur' }],
};

function openCreate(): void {
  Object.assign(createForm, { username: '', displayName: '', email: '', password: '', systemAdmin: false });
  createDialog.value = true;
}

async function submitCreate(): Promise<void> {
  if (creating.value) return;
  if (!(await validateForm(createFormRef.value))) return;
  creating.value = true;
  try {
    await createUser({
      username: createForm.username.trim(),
      password: createForm.password,
      displayName: createForm.displayName.trim(),
      email: createForm.email.trim() || null,
      systemAdmin: createForm.systemAdmin,
    });
    ElMessage.success('用户已创建');
    createDialog.value = false;
    await load();
  } catch {
    // 请求层已提示
  } finally {
    creating.value = false;
  }
}

// ---------------------------------------------------------------------------
// 编辑（显示名 / 邮箱 / 系统管理员 / 启用）
// ---------------------------------------------------------------------------

const editDialog = ref(false);
const editing = ref(false);
const editingUser = ref<UserDTO | null>(null);
const editFormRef = ref<FormInstance>();
const editForm = reactive({ displayName: '', email: '', systemAdmin: false, enable: true });

const editRules: FormRules<typeof editForm> = {
  displayName: [
    { required: true, message: '请输入显示名', trigger: 'blur' },
    { max: 50, message: '显示名不能超过 50 个字符', trigger: 'blur' },
  ],
  email: [
    { type: 'email', message: '邮箱格式不正确', trigger: 'blur' },
    { max: 100, message: '邮箱不能超过 100 个字符', trigger: 'blur' },
  ],
};

function openEdit(user: UserDTO): void {
  editingUser.value = user;
  Object.assign(editForm, {
    displayName: user.displayName,
    email: user.email ?? '',
    systemAdmin: user.systemAdmin,
    enable: user.enable,
  });
  editDialog.value = true;
}

async function submitEdit(): Promise<void> {
  if (editing.value) return;
  const target = editingUser.value;
  if (!target) return;
  if (!(await validateForm(editFormRef.value))) return;
  if (selfChangeBlocked(target, editForm)) return;
  editing.value = true;
  try {
    await updateUser(target.id, {
      displayName: editForm.displayName.trim(),
      email: editForm.email.trim() || null,
      systemAdmin: editForm.systemAdmin,
      enable: editForm.enable,
    });
    ElMessage.success('用户已更新');
    editDialog.value = false;
    refreshMeIfNeeded(target.id);
    await load();
  } catch {
    // 请求层已提示
  } finally {
    editing.value = false;
  }
}

/** 防止管理员把自己锁在外面：不能取消自己的系统管理员权限、不能停用自己 */
function isSelf(user: UserDTO): boolean {
  return auth.user?.id === user.id;
}

function selfChangeBlocked(user: UserDTO, next: { systemAdmin: boolean; enable: boolean }): boolean {
  if (!isSelf(user)) return false;
  if (user.systemAdmin && !next.systemAdmin) {
    ElMessage.warning('不能取消自己的系统管理员权限');
    return true;
  }
  if (!next.enable) {
    ElMessage.warning('不能停用自己的账号');
    return true;
  }
  return false;
}

async function toggleEnable(user: UserDTO, enable: boolean): Promise<void> {
  if (selfChangeBlocked(user, { systemAdmin: user.systemAdmin, enable })) return;
  try {
    await updateUser(user.id, {
      displayName: user.displayName,
      email: user.email,
      systemAdmin: user.systemAdmin,
      enable,
    });
    refreshMeIfNeeded(user.id);
  } catch {
    // 请求层已提示
  }
  // 成功或失败都以服务端数据为准
  await load();
}

// ---------------------------------------------------------------------------
// 重置密码
// ---------------------------------------------------------------------------

const passwordDialog = ref(false);
const resetting = ref(false);
const passwordTarget = ref<UserDTO | null>(null);
const passwordFormRef = ref<FormInstance>();
const passwordForm = reactive({ newPassword: '', confirm: '' });

const passwordRules: FormRules<typeof passwordForm> = {
  newPassword: [{ required: true, message: '请输入新密码', trigger: 'blur' }, { min: 6, max: 72, message: '密码长度须为 6 ~ 72 位', trigger: 'blur' }],
  confirm: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (_rule: unknown, value: string, callback: (error?: string | Error) => void) => {
        callback(value === passwordForm.newPassword ? undefined : new Error('两次输入的密码不一致'));
      },
      trigger: 'blur',
    },
  ],
};

function openPassword(user: UserDTO): void {
  passwordTarget.value = user;
  Object.assign(passwordForm, { newPassword: '', confirm: '' });
  passwordDialog.value = true;
}

async function submitPassword(): Promise<void> {
  if (resetting.value) return;
  const target = passwordTarget.value;
  if (!target) return;
  if (!(await validateForm(passwordFormRef.value))) return;
  resetting.value = true;
  try {
    await resetPassword(target.id, passwordForm.newPassword);
    ElMessage.success(`已重置“${target.displayName}”的密码`);
    passwordDialog.value = false;
  } catch {
    // 请求层已提示
  } finally {
    resetting.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <span class="card-title">用户管理</span>
      <el-input v-model="keywordInput" placeholder="按用户名 / 显示名搜索" clearable class="search-input" @keyup.enter="search" @clear="search">
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <el-button :icon="Search" @click="search">搜索</el-button>
      <span class="flex-spacer" />
      <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
      <el-button type="primary" :icon="Plus" @click="openCreate">新建用户</el-button>
    </div>

    <div class="card">
      <el-table v-loading="loading" :data="list" stripe empty-text="没有符合条件的用户">
        <el-table-column label="用户名" min-width="150" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="mono">{{ row.username }}</span>
          </template>
        </el-table-column>
        <el-table-column label="显示名" min-width="150" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.displayName }}
            <el-tag v-if="auth.user && auth.user.id === row.id" size="small" effect="plain" disable-transitions class="self-tag">我</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="邮箱" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">{{ row.email || '—' }}</template>
        </el-table-column>
        <el-table-column label="系统管理员" width="110" align="center">
          <template #default="{ row }">
            <el-tag :type="row.systemAdmin ? 'warning' : 'info'" size="small" disable-transitions>{{ row.systemAdmin ? '是' : '否' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="启用" width="90" align="center">
          <template #default="{ row }">
            <el-switch :model-value="row.enable" @change="(value: string | number | boolean) => toggleEnable(row as UserDTO, Boolean(value))" />
          </template>
        </el-table-column>
        <el-table-column label="创建时间" width="165">
          <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" :icon="Edit" @click="openEdit(row as UserDTO)">编辑</el-button>
            <el-button link type="primary" :icon="Key" @click="openPassword(row as UserDTO)">重置密码</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 新建用户 -->
    <el-dialog v-model="createDialog" title="新建用户" width="480px" :close-on-click-modal="false" destroy-on-close>
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-width="96px" @submit.prevent="submitCreate">
        <el-form-item label="用户名" prop="username">
          <el-input v-model="createForm.username" maxlength="50" autocomplete="off" placeholder="登录账号，创建后不可修改" />
        </el-form-item>
        <el-form-item label="显示名" prop="displayName">
          <el-input v-model="createForm.displayName" maxlength="50" autocomplete="off" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="createForm.email" maxlength="100" autocomplete="off" placeholder="选填" />
        </el-form-item>
        <el-form-item label="初始密码" prop="password">
          <el-input v-model="createForm.password" type="password" show-password maxlength="72" autocomplete="new-password" />
        </el-form-item>
        <el-form-item label="系统管理员">
          <el-switch v-model="createForm.systemAdmin" />
          <span class="form-hint inline">系统管理员可以管理所有用户、组织和项目</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createDialog = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">确定</el-button>
      </template>
    </el-dialog>

    <!-- 编辑用户 -->
    <el-dialog v-model="editDialog" :title="`编辑用户：${editingUser?.username ?? ''}`" width="480px" :close-on-click-modal="false" destroy-on-close>
      <el-form ref="editFormRef" :model="editForm" :rules="editRules" label-width="96px" @submit.prevent="submitEdit">
        <el-form-item label="显示名" prop="displayName">
          <el-input v-model="editForm.displayName" maxlength="50" autocomplete="off" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="editForm.email" maxlength="100" autocomplete="off" placeholder="选填" />
        </el-form-item>
        <el-form-item label="系统管理员">
          <el-switch v-model="editForm.systemAdmin" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="editForm.enable" />
          <span class="form-hint inline">停用后该用户无法登录；已登录的会话在 Token 过期前仍有效</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDialog = false">取消</el-button>
        <el-button type="primary" :loading="editing" @click="submitEdit">确定</el-button>
      </template>
    </el-dialog>

    <!-- 重置密码 -->
    <el-dialog v-model="passwordDialog" :title="`重置密码：${passwordTarget?.username ?? ''}`" width="420px" :close-on-click-modal="false" destroy-on-close>
      <el-form ref="passwordFormRef" :model="passwordForm" :rules="passwordRules" label-width="96px" @submit.prevent="submitPassword">
        <el-form-item label="新密码" prop="newPassword">
          <el-input v-model="passwordForm.newPassword" type="password" show-password maxlength="72" autocomplete="new-password" />
        </el-form-item>
        <el-form-item label="确认密码" prop="confirm">
          <el-input v-model="passwordForm.confirm" type="password" show-password maxlength="72" autocomplete="new-password" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="passwordDialog = false">取消</el-button>
        <el-button type="primary" :loading="resetting" @click="submitPassword">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.search-input {
  width: 260px;
}

.self-tag {
  margin-left: 6px;
}

.form-hint {
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.form-hint.inline {
  margin-left: 10px;
}
</style>
