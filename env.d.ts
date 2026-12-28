/// <reference types="vite/client" />

/** 只有 VITE_ 前缀的环境变量会暴露给前端代码（import.meta.env.VITE_*） */
interface ImportMetaEnv {
  /** 开发服务器 /api 代理的目标后端地址，仅开发期使用，如 http://10.0.0.8:8080 */
  readonly VITE_API_TARGET?: string;
  /** 接口基地址；独立部署时在构建前指定，如 http://10.0.0.8:8080/api，缺省为同源 /api */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** *.vue 模块声明：供不识别单文件组件的工具（IDE 的 TS 服务、纯 tsc）使用；vue-tsc 使用各组件的真实类型 */
declare module '*.vue' {
  import type { DefineComponent } from 'vue';

  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>;
  export default component;
}
