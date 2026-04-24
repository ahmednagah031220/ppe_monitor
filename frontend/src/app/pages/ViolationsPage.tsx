import { useState } from "react";
import { Filter, Search, Download, Calendar as CalendarIcon, AlertTriangle } from "lucide-react";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Badge } from "../components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Calendar } from "../components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { format } from "date-fns";

const violations = [
  {
    id: "V-2024-001",
    timestamp: "2024-04-14 14:32:15",
    camera: "Camera 3 - Zone B",
    workerId: "W-1234",
    type: "Helmet, Vest",
    confidence: 98,
    status: "Pending",
  },
  {
    id: "V-2024-002",
    timestamp: "2024-04-14 14:15:42",
    camera: "Camera 1 - Entrance",
    workerId: "W-5678",
    type: "Gloves",
    confidence: 95,
    status: "Resolved",
  },
  {
    id: "V-2024-003",
    timestamp: "2024-04-14 13:48:23",
    camera: "Camera 2 - Zone A",
    workerId: "W-9012",
    type: "Helmet",
    confidence: 92,
    status: "Pending",
  },
  {
    id: "V-2024-004",
    timestamp: "2024-04-14 13:12:58",
    camera: "Camera 3 - Zone B",
    workerId: "W-3456",
    type: "Vest, Goggles",
    confidence: 89,
    status: "Acknowledged",
  },
  {
    id: "V-2024-005",
    timestamp: "2024-04-14 12:45:31",
    camera: "Camera 1 - Entrance",
    workerId: "W-7890",
    type: "Boots",
    confidence: 94,
    status: "Resolved",
  },
];

export function ViolationsPage() {
  const [selectedViolation, setSelectedViolation] = useState<string | null>(null);
  const [date, setDate] = useState<Date>();

  const violation = violations.find((v) => v.id === selectedViolation);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Violation Logs</h1>
          <p className="text-muted-foreground mt-1">
            Detailed history of PPE compliance violations
          </p>
        </div>
        <Button>
          <Download className="size-4 mr-2" />
          Export Report
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="size-5 text-muted-foreground" />
          <h3 className="font-semibold">Filters</h3>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input placeholder="Violation ID, Worker ID..." className="pl-9" />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Camera</label>
            <Select>
              <SelectTrigger>
                <SelectValue placeholder="All Cameras" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Cameras</SelectItem>
                <SelectItem value="cam1">Camera 1 - Entrance</SelectItem>
                <SelectItem value="cam2">Camera 2 - Zone A</SelectItem>
                <SelectItem value="cam3">Camera 3 - Zone B</SelectItem>
                <SelectItem value="cam4">Camera 4 - Exit</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Violation Type</label>
            <Select>
              <SelectTrigger>
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="helmet">Helmet</SelectItem>
                <SelectItem value="vest">Vest</SelectItem>
                <SelectItem value="gloves">Gloves</SelectItem>
                <SelectItem value="boots">Boots</SelectItem>
                <SelectItem value="goggles">Goggles</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Date Range</label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-start text-left font-normal">
                  <CalendarIcon className="mr-2 size-4" />
                  {date ? format(date, "PPP") : "Select date"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={date} onSelect={setDate} initialFocus />
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </Card>

      {/* Violations Table */}
      <Card>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="font-bold">Timestamp</TableHead>
                <TableHead className="font-bold">Violation ID</TableHead>
                <TableHead className="font-bold">Camera</TableHead>
                <TableHead className="font-bold">Worker ID</TableHead>
                <TableHead className="font-bold">Violation Type</TableHead>
                <TableHead className="font-bold">Confidence</TableHead>
                <TableHead className="font-bold">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {violations.map((violation) => (
                <TableRow
                  key={violation.id}
                  className="cursor-pointer hover:bg-accent/50"
                  onClick={() => setSelectedViolation(violation.id)}
                >
                  <TableCell className="font-mono text-sm">{violation.timestamp}</TableCell>
                  <TableCell className="font-mono font-semibold">{violation.id}</TableCell>
                  <TableCell>{violation.camera}</TableCell>
                  <TableCell className="font-mono">{violation.workerId}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {violation.type.split(", ").map((type) => (
                        <Badge key={type} variant="destructive" className="text-xs">
                          {type}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="font-semibold">{violation.confidence}%</span>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        violation.status === "Resolved"
                          ? "default"
                          : violation.status === "Pending"
                          ? "destructive"
                          : "secondary"
                      }
                    >
                      {violation.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Violation Detail Modal */}
      <Dialog open={!!selectedViolation} onOpenChange={() => setSelectedViolation(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-destructive" />
              Violation Details - {violation?.id}
            </DialogTitle>
          </DialogHeader>

          {violation && (
            <div className="space-y-6">
              {/* Violation Image */}
              <div className="relative aspect-video rounded-lg bg-gradient-to-br from-destructive/20 to-destructive/5 flex items-center justify-center overflow-hidden">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(239,68,68,0.1),transparent)]" />
                <AlertTriangle className="size-20 text-destructive relative z-10" />
              </div>

              {/* Metadata Grid */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Timestamp</p>
                  <p className="font-mono font-semibold">{violation.timestamp}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Camera Location</p>
                  <p className="font-semibold">{violation.camera}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Worker ID</p>
                  <p className="font-mono font-semibold">{violation.workerId}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Confidence Score</p>
                  <p className="font-semibold">{violation.confidence}%</p>
                </div>
              </div>

              {/* PPE Status */}
              <div>
                <p className="text-sm text-muted-foreground mb-2">Detected PPE Status</p>
                <div className="grid gap-2 grid-cols-2 md:grid-cols-3">
                  {["Helmet", "Vest", "Gloves", "Boots", "Goggles"].map((item) => (
                    <div
                      key={item}
                      className={`p-3 rounded-lg border-2 ${
                        violation.type.includes(item)
                          ? "border-destructive bg-destructive/10"
                          : "border-success bg-success/10"
                      }`}
                    >
                      <p className="text-sm font-semibold">{item}</p>
                      <p className="text-xs text-muted-foreground">
                        {violation.type.includes(item) ? "Missing" : "Detected"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <Button className="flex-1">Mark as Resolved</Button>
                <Button variant="outline" className="flex-1">
                  Acknowledge
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
