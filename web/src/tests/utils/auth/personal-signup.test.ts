import { expect, test } from "bun:test";
import { validateEmail, validateRegisterEmail } from "@/utils/auth/register-rules";

test("个人邮箱精确匹配域名，现有账号仍可以任意原邮箱登录", () => {
  const allowed = ["qq.com", "163.com", "126.com", "gmail.com", "outlook.com", "hotmail.com"];
  for (const domain of allowed)
    expect(validateRegisterEmail("Member@" + domain.toUpperCase(), allowed)).toBeNull();
  for (const email of [
    "me@example.org",
    "a@mail.qq.com",
    "a@qq.com.example",
    "a+1@gmail.com",
    "x@not163.com",
  ]) {
    expect(validateRegisterEmail(email, allowed)).toBeTruthy();
    expect(validateEmail(email)).toBeNull();
  }
});
