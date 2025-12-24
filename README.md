# Glimpse

a dead-simple camera app for my use and experiments.

## Features
1. minimal ui, literally one button to take photo
2. better quality film simulations than the garbage apps


## Devlog

using webgl for image processing using a very hacky workaround by creating an empty webview and sending the image data to it for processing.

### wtf why?
For quick iterations.
1. I'm faster at webgl,
2. the native stuff (rn-skia and rn-webgpu) don't work with Expo Go

but once I'm happy with my shaders and stuff, we will move all this to "proper" native code.

Built by Sid and Claude.
