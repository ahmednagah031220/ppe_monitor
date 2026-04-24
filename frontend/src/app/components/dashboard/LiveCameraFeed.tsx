import { Video, VideoOff } from "lucide-react";
import { Badge } from "../ui/badge";
import { cn } from "../ui/utils";

const cameras = [
  { id: 1, name: "Camera 1 - Entrance", online: true, location: "Main Gate" },
  { id: 2, name: "Camera 2 - Zone A", online: true, location: "Construction Area" },
  { id: 3, name: "Camera 3 - Zone B", online: true, location: "Equipment Storage" },
  { id: 4, name: "Camera 4 - Exit", online: false, location: "Exit Gate" },
];

export function LiveCameraFeed() {
  return (
    <div className="grid grid-cols-2 gap-3">
      {cameras.map((camera) => (
        <div
          key={camera.id}
          className={cn(
            "relative aspect-video rounded-lg overflow-hidden border-2 transition-all",
            camera.online
              ? "border-success/50 hover:border-success"
              : "border-muted bg-muted/20"
          )}
        >
          {camera.online ? (
            <div className="relative w-full h-full bg-gradient-to-br from-slate-800 to-slate-900 flex items-center justify-center">
              {/* Simulated camera feed - you would replace this with actual video feed */}
              <div className="absolute inset-0 opacity-20">
                <div className="w-full h-full bg-[linear-gradient(0deg,transparent_24%,rgba(255,255,255,.05)_25%,rgba(255,255,255,.05)_26%,transparent_27%,transparent_74%,rgba(255,255,255,.05)_75%,rgba(255,255,255,.05)_76%,transparent_77%,transparent),linear-gradient(90deg,transparent_24%,rgba(255,255,255,.05)_25%,rgba(255,255,255,.05)_26%,transparent_27%,transparent_74%,rgba(255,255,255,.05)_75%,rgba(255,255,255,.05)_76%,transparent_77%,transparent)] bg-[length:50px_50px]" />
              </div>
              <Video className="size-12 text-white/50" />

              {/* Camera info overlay */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3">
                <p className="text-white text-xs font-mono">{camera.name}</p>
                <p className="text-white/70 text-xs">{camera.location}</p>
              </div>

              {/* Status indicator */}
              <div className="absolute top-2 right-2">
                <Badge className="bg-success text-success-foreground animate-pulse">
                  LIVE
                </Badge>
              </div>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2">
              <VideoOff className="size-8 text-muted-foreground" />
              <p className="text-xs text-muted-foreground">Offline</p>
              <p className="text-xs font-mono text-muted-foreground">{camera.name}</p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
