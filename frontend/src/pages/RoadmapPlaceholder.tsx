import React from "react"
import { Construction, ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

interface RoadmapPlaceholderProps {
  title: string
  subtitle: string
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
    <div className="flex flex-col items-center justify-center min-h-[60vh] max-w-lg mx-auto text-center space-y-4">
      <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
        <Construction className="h-6 w-6" />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-center gap-2">
          <h2 className="text-lg font-bold tracking-tight">{title}</h2>
          <Badge variant="outline" className="text-[10px] font-mono">
            Upcoming Phase
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>

      <Card className="w-full text-left shadow-xs">
        <CardContent className="p-4 space-y-2 text-xs">
          <span className="font-semibold text-foreground block">Planned Capabilities:</span>
          <ul className="space-y-1.5 list-disc list-inside text-muted-foreground">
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
        className="gap-1.5 text-xs shadow-xs"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Return to Configuration Studio</span>
      </Button>
    </div>
  )
}
