import React from "react"
import { LayoutGrid, ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

interface RoadmapPlaceholderProps {
  title: string
  subtitle?: string
  details: string[]
  onBackToConfig: () => void
}

export const RoadmapPlaceholder: React.FC<RoadmapPlaceholderProps> = ({
  title,
  subtitle,
  details,
  onBackToConfig,
}) => {
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] max-w-md mx-auto text-center space-y-3">
      <div className="h-10 w-10 rounded-md bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
        <LayoutGrid className="h-5 w-5" />
      </div>

      <div className="space-y-0.5">
        <h2 className="text-sm font-bold tracking-tight text-foreground">{title}</h2>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>

      <Card className="w-full text-left shadow-xs rounded-md border border-border/80 bg-card/60">
        <CardContent className="p-3 space-y-1.5 text-xs">
          <span className="font-semibold text-foreground block text-xs">Features in Card View:</span>
          <ul className="space-y-1 list-disc list-inside text-muted-foreground text-[11px]">
            {details.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Button
        variant="default"
        size="sm"
        onClick={onBackToConfig}
        className="gap-1.5 text-xs rounded-[3px] shadow-xs h-7 px-3 bg-sky-600 hover:bg-sky-500 text-white"
      >
        <ArrowLeft className="h-3 w-3" />
        <span>Return to Configuration Studio</span>
      </Button>
    </div>
  )
}
