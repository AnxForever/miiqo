import { poseAt } from "@/components/miiqo/art";
import { expect, test } from "bun:test";
import { authExpression, createMotion } from "@/pages/login/director-motion";

test("快速从看表单切到遮眼再回头，始终沿用屏幕上的姿势", () => {
  const motion = createMotion("look");
  motion.set("sleep", true);
  expect(motion.weights.look).toBe(1);
  motion.advance(0.08);
  const mid = { ...motion.weights };
  expect(mid.sleep).toBeGreaterThan(0);
  expect(mid.sleep).toBeLessThan(1);
  motion.set("think", true);
  expect(motion.weights).toEqual(mid);
  motion.advance(0.05);
  expect(motion.weights.sleep).toBeGreaterThan(0);
  expect(motion.weights.think).toBeGreaterThan(0);
  expect(Object.values(motion.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  motion.advance(1);
  expect(motion.weights.think).toBe(1);
  expect(motion.weights.look).toBe(0);
  expect(motion.weights.sleep).toBe(0);
});

test("重复的表单变化不会重新开始同一段动作，耳朵比眼睛稍晚落稳", () => {
  const motion = createMotion("board");
  motion.set("wave", true);
  motion.advance(0.12);
  motion.set("wave", true);
  motion.advance(0.12);
  expect(motion.weights.wave).toBe(1);
  expect(motion.follow.wave).toBeLessThan(1);
  motion.advance(0.08);
  expect(motion.follow.wave).toBe(1);
});

test("开场完整展开、眨眼再收回，闲置的双 i 与首页静止字标一致", () => {
  const motion = createMotion("take");
  const frame = () => authExpression(motion, 0);
  expect(frame().reveal).toBe(0);
  motion.advance(0.36);
  expect(frame().reveal).toBeCloseTo(0.5);
  motion.advance(0.48);
  expect(frame().reveal).toBe(1);
  expect(frame().blink).toBeGreaterThan(0.8);
  motion.advance(0.6);
  expect(frame().reveal).toBeCloseTo(0.5);
  expect(motion.advance(0.6)).toBe(false);
  const letters = { ...poseAt(0, "idle"), cover: 0 };
  expect(authExpression(motion, 1)).toEqual(letters);
  for (const mode of ["board", "wave", "think", "fail"] as const) {
    motion.set(mode, false);
    motion.advance(5);
    expect(frame()).toEqual(letters);
  }
});

test("聚焦才重新展开，换字段时兔子留在原位，失焦后收回", () => {
  const motion = createMotion("take");
  const frame = () => authExpression(motion, 0);
  motion.advance(2);
  motion.set("look", true);
  expect(frame().reveal).toBe(0);
  motion.advance(0.18);
  expect(frame().reveal).toBeCloseTo(0.5);
  motion.advance(0.22);
  expect(frame().gazeX).toBeGreaterThan(0);
  motion.set("sleep", true);
  motion.advance(0.12);
  expect(frame().reveal).toBe(1);
  expect(frame().blink).toBe(1);
  expect(frame().cover).toBeGreaterThan(0);
  expect(frame().cover).toBeLessThan(1);
  motion.advance(0.3);
  expect(frame().cover).toBe(1);
  motion.set("monitor", true);
  motion.advance(0.4);
  expect(frame().reveal).toBe(1);
  expect(frame().cover).toBe(0);
  motion.set("monitor", false);
  motion.advance(0.22);
  expect(frame().reveal).toBeGreaterThan(0);
  expect(frame().reveal).toBeLessThan(1);
  motion.advance(0.4);
  expect(frame().reveal).toBe(0);
});

test("开场收耳或失焦回落时可从当前帧再展开，不重放开场", () => {
  const motion = createMotion("wave");
  const frame = () => authExpression(motion, 0);
  motion.advance(1.43);
  for (let i = 0; i < 2; i++) {
    const mid = frame();
    expect(mid.reveal).toBeGreaterThan(0);
    expect(mid.reveal).toBeLessThan(1);
    motion.set("look", true);
    expect(frame()).toEqual(mid);
    motion.advance(0.08);
    expect(frame().reveal).toBeGreaterThan(mid.reveal);
    motion.advance(2);
    expect(frame().reveal).toBe(1);
    motion.set("wave", false);
    motion.advance(0.22);
  }
  motion.advance(2);
  expect(frame().reveal).toBe(0);
});

test("输入框在开场前获得焦点时立即接管，密码模式保持遮眼", () => {
  const motion = createMotion("take");
  motion.advance(0.04);
  motion.set("sleep", true);
  motion.advance(0.4);
  expect(authExpression(motion, 0).cover).toBe(1);
  motion.advance(2);
  expect(authExpression(motion, 0).reveal).toBe(1);
});

test("正眨眼时点邮箱，眼皮先完成眨眼，兔子留在输入态", () => {
  const motion = createMotion("take");
  motion.advance(0.84);
  const blink = authExpression(motion, 0);
  expect(blink.blink).toBeGreaterThan(0.9);
  motion.set("look", true);
  expect(authExpression(motion, 0)).toEqual(blink);
  motion.advance(0.2);
  expect(authExpression(motion, 0).blink).toBe(0);
  motion.advance(2);
  expect(motion.reveal).toBe(1);
});
