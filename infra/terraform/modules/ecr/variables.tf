variable "name" {
  description = "Repository name, for example agilesaas/web."
  type        = string
}

variable "keep_images" {
  description = "Number of images to retain."
  type        = number
  default     = 30
}

variable "tags" {
  type    = map(string)
  default = {}
}
