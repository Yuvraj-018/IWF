import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";

/** A password box with an eye button to show or hide what was typed. */
export function PasswordInput({ className = "", ...props }: Omit<ComponentProps<"input">, "type">) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <span className="relative block">
      <input {...props} type={shown ? "text" : "password"} className={`${className} !pr-11`} />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        disabled={props.disabled}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-slate-400 hover:text-orange-500 cursor-pointer"
      >
        <Icon className="w-4 h-4" aria-hidden />
      </button>
    </span>
  );
}
